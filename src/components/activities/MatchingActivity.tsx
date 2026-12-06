import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react'
import type { ActivityDefinition, ActivityElement, SlideElement } from '../../types'
import { checkMatchingAnswers, clearWrongMatchingPlacements, placeMatchingMaterial } from '../../viewer/activities/matching'
import { matchingSession } from '../../viewer/activities/matching-session'
import { matchingDropTarget } from '../../viewer/activities/matching-drop'
import { playActivityAudio } from '../../viewer/activities/activity-audio'
import { ActivityElementRenderer } from './ActivityElementRenderer'
import { matchingStyles as styles } from './matching-styles'
import { useMatchingMotion } from './useMatchingMotion'
import { MatchingResult } from './MatchingResult'

const BASE = (import.meta.env?.BASE_URL || '/').replace(/\/?$/, '/')
const generalAsset = (name: string) => `${BASE}activity-ui/general/${name}`

interface Point { x: number; y: number }
interface Gesture { id: string; pointer: number; start: Point; origin: Point; node: HTMLElement }

/** 在画布原坐标中操作保存素材；只有摆放和判题结果属于放映会话。 */
export function MatchingActivity({ definition, elements, resourceMap, active, width, height, scale }: {
  definition: ActivityDefinition; elements: SlideElement[]; resourceMap: Record<string, string>; active: boolean
  width: number; height: number; scale: number
}) {
  const [, refresh] = useState(0)
  const [preview, setPreview] = useState<{ id: string; point: Point } | null>(null)
  const [targets, setTargets] = useState<Record<string, Point>>({})
  const [hovered, setHovered] = useState<string | null>(null)
  // 官方只在全部空位填满后才挂载 CheckAnswerControl；成功后按钮播放 0.35s 缩放淡出再移除。
  const [pressing, setPressing] = useState(false)
  const [tipReady, setTipReady] = useState(false)
  const timers = useRef<number[]>([])
  const root = useRef<HTMLDivElement>(null)
  const slots = useRef(new Map<string, HTMLButtonElement>())
  const gesture = useRef<Gesture | null>(null)
  const suppressClick = useRef(false)
  const config = definition.matching!
  const session = matchingSession(definition)
  // 官方活动控件按 1920×1080 设计坐标，换算到幻灯片坐标后随画布缩放。
  const unit = width / 1920
  const update = () => refresh(value => value + 1)
  const clearTimers = () => {
    timers.current.forEach(id => window.clearTimeout(id))
    timers.current = []
  }
  useEffect(() => () => clearTimers(), [])
  const allFilled = config.targets.length > 0 && config.targets.every(target => session.placements[target.id])
  const members = elements.filter((element): element is ActivityElement => element.type === 'activity'
    && element.activityId === definition.id)
  const byId = new Map(members.map(element => [element.id, element]))
  const plainText: Record<string, string> = {}
  for (const element of members) {
    if (!element.contents.length && !/ExtChar|ElementRootChar|Formula/i.test(element.rawXml || '') && element.text) {
      plainText[element.id] = element.text.textLines.map(line => line.textRuns.map(run => run.text).join('')).join('\n')
    }
  }
  const cancel = () => {
    const current = gesture.current
    gesture.current = null
    if (current?.node.hasPointerCapture?.(current.pointer)) current.node.releasePointerCapture(current.pointer)
    setPreview(null)
    setHovered(null)
  }
  useEffect(() => {
    cancel()
    const blur = () => { cancel(); session.selectedId = null; update() }
    window.addEventListener('blur', blur)
    document.addEventListener('visibilitychange', blur)
    return () => { cancel(); window.removeEventListener('blur', blur); document.removeEventListener('visibilitychange', blur) }
  }, [active, definition, scale])
  // 空位来自画布中的实际排版，缩放后仍按幻灯片坐标吸附。
  useLayoutEffect(() => {
    const measure = () => {
      const bounds = root.current?.getBoundingClientRect()
      if (!bounds || !(scale > 0)) return
      const next: Record<string, Point> = {}
      slots.current.forEach((node, id) => {
        const rect = node.getBoundingClientRect()
        const material = byId.get(session.placements[id]) || (config.kind === 'TextMatch'
          ? byId.get(config.targets.find(target => target.id === id)!.answerIds[0]) : undefined)
        next[id] = { x: (rect.left - bounds.left) / scale + (rect.width / scale - (material?.width || rect.width / scale)) / (config.kind === 'TextMatch' ? 1 : 2),
          y: (rect.top - bounds.top) / scale + (rect.height / scale - (material?.height || rect.height / scale)) / 2 }
      })
      setTargets(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next)
    }
    measure()
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    if (root.current) observer?.observe(root.current)
    slots.current.forEach(node => observer?.observe(node))
    let disposed = false
    void document.fonts?.ready.then(() => { if (!disposed) measure() })
    return () => { disposed = true; observer?.disconnect() }
  })
  const place = (id: string, targetId: string | null) => {
    if (!active) return
    const displaced = targetId && session.placements[targetId]
    if (displaced && displaced !== id) delete session.positions[displaced]
    delete session.positions[id]
    session.placements = placeMatchingMaterial(config, session.placements, id, targetId)
    session.checked = null
    session.selectedId = null
    setPressing(false)
    setTipReady(false)
    clearTimers()
    if (targetId) playActivityAudio(definition, 'DragIn')
    update()
  }
  const runCheck = () => {
    cancel()
    clearTimers()
    const checked = checkMatchingAnswers(config, session.placements, plainText)
    session.checked = checked
    session.selectedId = null
    if (config.kind === 'TextMatch') playActivityAudio(definition, 'CheckAnswer')
    if (checked.complete) {
      // 官方先播放 CheckAnswerAnimation，0.35s 结束后再开始 TrueTipAnimation。
      playActivityAudio(definition, 'AllTrue')
      setPressing(true)
      setTipReady(false)
      timers.current.push(window.setTimeout(() => { setPressing(false); setTipReady(true) }, 350))
    } else {
      setPressing(false)
      setTipReady(false)
      if (config.kind === 'TextMatch') {
        // 官方 TextMatch 不显示逐空位提示，错误素材动画退回原位置并播放 moveback。
        for (const id of checked.wrongTargetIds) {
          const materialId = session.placements[id]
          if (materialId) delete session.positions[materialId]
        }
        session.placements = clearWrongMatchingPlacements(config, session.placements, checked)
        playActivityAudio(definition, 'CheckAnswer_Wrong')
      } else {
        // 官方 GapFilling 按热点顺序每 0.3s 弹出一个 √/×，并逐个播放对错音效。
        const tips = config.targets.map((target, index) => ({ index,
          correct: checked.correctTargetIds.includes(target.id),
          wrong: checked.wrongTargetIds.includes(target.id) })).filter(tip => tip.correct || tip.wrong)
        tips.forEach((tip, order) => {
          timers.current.push(window.setTimeout(() => playActivityAudio(definition,
            tip.correct ? 'CheckAnswer_True' : 'CheckAnswer_Wrong'), order * 300))
        })
      }
    }
    update()
  }
  const materialPoint = (element: ActivityElement) => {
    const target = Object.keys(session.placements).find(id => session.placements[id] === element.id)
    const rect = target && slots.current.get(target)?.getBoundingClientRect()
    const bounds = root.current?.getBoundingClientRect()
    if (rect && bounds && scale > 0) return {
      x: (rect.left - bounds.left) / scale + (rect.width / scale - element.width) / (config.kind === 'TextMatch' ? 1 : 2),
      y: (rect.top - bounds.top) / scale + (rect.height / scale - element.height) / 2
    }
    return target && targets[target] ? targets[target] : session.positions[element.id] || { x: element.x, y: element.y }
  }
  const points = Object.fromEntries(config.materials.map(item => [item.id,
    preview?.id === item.id ? preview.point : materialPoint(byId.get(item.id)!)]))
  const materialNodes = useMatchingMotion(points, gesture.current?.id || null, !!session.checked,
    Object.values(session.placements))
  const handleEnd = (event: ReactPointerEvent) => {
    const current = gesture.current
    if (!current || current.pointer !== event.pointerId) return
    const moved = Math.hypot(event.clientX - current.start.x, event.clientY - current.start.y) > 5
    cancel()
    if (!active || !moved) return
    suppressClick.current = true
    const bounds = root.current!.getBoundingClientRect()
    const element = byId.get(current.id)!
    const left = bounds.left + current.origin.x * scale + event.clientX - current.start.x
    const top = bounds.top + current.origin.y * scale + event.clientY - current.start.y
    const material = { left, top, width: element.width * scale, height: element.height * scale,
      right: left + element.width * scale, bottom: top + element.height * scale }
    // 最后一次 pointerup 也可能有位移，动画从实际松手点开始。
    points[current.id] = { x: (left - bounds.left) / scale, y: (top - bounds.top) / scale }
    const targetId = matchingDropTarget([...slots.current].map(([id, node]) => ({ id, rect: node.getBoundingClientRect() })),
      material, { x: event.clientX, y: event.clientY })
    place(current.id, targetId)
    if (!targetId) {
      session.positions[current.id] = { x: (left - bounds.left) / scale, y: (top - bounds.top) / scale }
      update()
    }
    event.preventDefault()
    event.stopPropagation()
  }
  const slot = (id: string, index: number) => {
    const material = byId.get(session.placements[id])
    const answers = config.targets.find(target => target.id === id)!.answerIds.map(answer => byId.get(answer))
    const slotWidth = Math.max(80, ...answers.map(answer => answer?.width || 0))
    const slotHeight = Math.max(40, ...answers.map(answer => answer?.height || 0))
    return <button key={id} ref={node => { if (node) slots.current.set(id, node); else slots.current.delete(id) }}
      type='button' data-matching-target={id} aria-label={`空位 ${index + 1}`} disabled={!active}
      style={{ ...styles.target, width: config.kind === 'TextMatch' ? 463 : Math.max(slotWidth, material?.width || 0),
        height: config.kind === 'TextMatch' ? 101 : Math.max(slotHeight, material?.height || 0),
        background: hovered === id ? '#60a5fa4d' : config.kind === 'TextMatch' ? 'transparent' : undefined,
        borderColor: config.kind === 'TextMatch' ? 'transparent' : undefined }}
      onClick={() => {
        if (session.selectedId) place(session.selectedId, id)
        else if (material) place(material.id, null)
       }}>{material || config.kind === 'TextMatch' ? '' : `空位 ${index + 1}`}</button>
  }
  const stem = config.stemId ? byId.get(config.stemId) : undefined
  return <div ref={root} style={{ ...styles.canvas, width, height }} data-activity-canvas={config.kind}
    data-activity-control='true' data-prevent-swipe='true'
    onPointerDownCapture={() => { suppressClick.current = false }}
    onClickCapture={event => {
      if (suppressClick.current) { suppressClick.current = false; event.preventDefault(); event.stopPropagation() }
    }}>
    <style>{`
      @keyframes matching-true-pop {
        0% { opacity: 0; transform: scale(1.5); }
        6.5% { opacity: 1; }
        10.4% { transform: scale(0.9); }
        14.3% { transform: scale(1.1); }
        33% { transform: scale(1); }
        47.8% { transform: scale(1); }
        73.9% { transform: scale(0.5); opacity: 1; }
        85%, 100% { transform: scale(0.5); opacity: 0; }
      }
      @keyframes matching-true-fade { from { opacity: 0; } to { opacity: 1; } }
      /* 官方 TrueTip 在 1.1s 后飞向 EndPoint，同时缩到 0.5 消失。 */
      @keyframes matching-true-fly {
        0%, 47.8% { transform: translate(0, 0); }
        73.9%, 100% { transform: translate(var(--matching-fly-x), var(--matching-fly-y)); }
      }
      /* 官方 CheckAnswerAnimation：0.1s 缩到 0.96、淡到 0.6，再 0.25s 放大到 1.2 并淡出。 */
      @keyframes matching-check-press {
        0% { transform: translateX(-50%) scale(1); opacity: 1; }
        28.57% { transform: translateX(-50%) scale(0.96); opacity: 0.6; }
        100% { transform: translateX(-50%) scale(1.2); opacity: 0; }
      }
    `}</style>
    {config.kind === 'TextMatch' ? config.targets.map((target, index) => {
      const container = byId.get(target.containerId)!
      return <div key={target.id} style={{ position: 'absolute', pointerEvents: 'auto',
        left: container.x - 463 + (definition.hotspotOffsets?.Container ?? definition.hotspotOffsets?.['1'] ?? 0),
        top: container.y + (container.height - 101) / 2 }}>
        {slot(target.id, index)}
      </div>
    }) : stem && <div style={{ position: 'absolute', left: stem.x, top: stem.y, width: stem.width,
      height: stem.height, transform: `rotate(${stem.rotation}deg)`, pointerEvents: 'none' }}>
      <ActivityElementRenderer element={{ ...stem, x: 0, y: 0, text: undefined, contents: [] }} scale={1}
        resourceMap={resourceMap} slideIndex={0} currentIndex={0} isEditMode={false} />
      <div style={{ ...styles.stem, left: stem.text?.x || 0, top: stem.text?.y || 0,
        width: stem.text?.width || stem.width, minHeight: stem.height,
        fontSize: stem.text?.textLines[0]?.textRuns[0]?.fontSize || 24 }}>
        {config.paragraphs.map((parts, i) => <p key={i} style={{ margin: '0 0 8px', whiteSpace: 'pre-wrap' }}>
          {parts.map((part, j) => part.kind === 'text' ? <span key={j}>{part.text}</span>
            : slot(part.targetId, config.targets.findIndex(target => target.id === part.targetId)))}
        </p>)}
      </div>
    </div>}
    {config.materials.map(item => {
      const element = byId.get(item.id)!
      const point = preview?.id === item.id ? preview.point : materialPoint(element)
      const selected = session.selectedId === item.id
      return <div key={item.id} ref={node => { if (node) materialNodes.current.set(item.id, node); else materialNodes.current.delete(item.id) }}
        role='button' tabIndex={active ? 0 : -1} aria-label={plainText[item.id] || item.name || '素材'}
        aria-disabled={!active} aria-pressed={selected} data-matching-material={item.id}
        style={{ ...styles.material, left: point.x, top: point.y, width: element.width, height: element.height,
          outline: selected ? '2px solid #1677ff' : undefined, zIndex: preview?.id === item.id ? 6 : 3,
          opacity: hovered && session.placements[hovered] === item.id && gesture.current?.id !== item.id ? 0.5 : 1,
          cursor: active ? preview?.id === item.id ? 'grabbing' : 'grab' : undefined }}
        onPointerDown={event => {
          if (!active || event.button !== 0 || gesture.current || !(scale > 0)) return
          event.preventDefault(); event.stopPropagation()
          session.selectedId = item.id
          session.checked = null
          gesture.current = { id: item.id, pointer: event.pointerId, start: { x: event.clientX, y: event.clientY },
            origin: materialPoint(element), node: event.currentTarget }
          event.currentTarget.setPointerCapture?.(event.pointerId)
          update()
        }} onPointerMove={event => {
          const current = gesture.current
          if (!current || current.pointer !== event.pointerId) return
          const point = { x: current.origin.x + (event.clientX - current.start.x) / scale,
            y: current.origin.y + (event.clientY - current.start.y) / scale }
          setPreview({ id: current.id, point })
          const bounds = root.current!.getBoundingClientRect()
          const left = bounds.left + point.x * scale, top = bounds.top + point.y * scale
          setHovered(matchingDropTarget([...slots.current].map(([id, node]) => ({ id, rect: node.getBoundingClientRect() })),
            { left, top, right: left + element.width * scale, bottom: top + element.height * scale,
              width: element.width * scale, height: element.height * scale }, { x: event.clientX, y: event.clientY }))
        }} onPointerUp={handleEnd} onPointerCancel={cancel}
        onLostPointerCapture={event => { if (gesture.current?.pointer === event.pointerId) cancel() }}
        onClick={() => { if (active) { session.selectedId = item.id; update() } }}
        onKeyDown={event => {
          if (active && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); session.selectedId = item.id; update() }
        }}>
        <ActivityElementRenderer element={{ ...element, x: 0, y: 0 }} scale={1}
          resourceMap={resourceMap} slideIndex={0} currentIndex={0} isEditMode={false} />
      </div>
    })}
    {session.checked && !session.checked.complete && config.kind === 'GapFilling'
      && config.targets.map((target, index) => ({ target, index }))
        .filter(({ target }) => session.placements[target.id]).map(({ target, index }, order) => {
          const point = targets[target.id]
          const material = byId.get(session.placements[target.id])
          if (!point || !material) return null
          const correct = session.checked!.correctTargetIds.includes(target.id)
          const size = 72 * unit
          return <MatchingResult key={target.id} id={target.id} index={index} correct={correct} size={size}
            x={point.x + material.width - 10 * unit - size / 2}
            y={point.y + material.height - 10 * unit - size / 2}
            delay={order * 300} />
        })}
    {session.checked?.complete && tipReady && (() => {
      const size = 284 * unit
      // TextMatch 官方从 x=300 处垂直居中弹出；GapFilling 在页面居中弹出。
      const left = config.kind === 'TextMatch' ? 300 * unit : (width - size) / 2
      const top = height / 2 - size / 2
      // 官方 TrueTip 在 1.1s 后飞向 EndPoint：TextMatch 左上 (100,145)，GapFilling 右上 (width-100,145)。
      const endX = config.kind === 'TextMatch' ? 100 * unit : width - 100 * unit
      const endY = 145 * unit
      return <div data-matching-truetip style={{ position: 'absolute', zIndex: 9, pointerEvents: 'none',
        left, top }}>
        <div style={{ width: size, height: size,
          '--matching-fly-x': `${endX - (left + size / 2)}px`,
          '--matching-fly-y': `${endY - (top + size / 2)}px`,
          animation: 'matching-true-fly 2.3s linear both' } as CSSProperties}>
          <div style={{ position: 'relative', width: size, height: size, transformOrigin: '50% 50%',
            animation: 'matching-true-pop 2.3s cubic-bezier(0.3, 0.7, 0.4, 1) both' }}>
            <img src={generalAsset('alltruebackground.png')} alt='' draggable={false}
              style={{ width: size, height: size, display: 'block' }} />
            <img src={generalAsset('alltruetips.png')} alt='' draggable={false}
              style={{ position: 'absolute', top: 0, right: 27 * unit, width: 196 * unit, height: 150 * unit,
                animation: 'matching-true-fade 0.18s 0.18s both' }} />
            <div style={{ position: 'absolute', left: 0, right: 0, bottom: 70 * unit, textAlign: 'center',
              fontSize: 42 * unit, fontWeight: 700, color: '#ffffff',
              animation: 'matching-true-fade 0.18s 0.15s both' }}>全部正确</div>
          </div>
        </div>
      </div>
    })()}
    <div style={styles.controls} onClick={event => event.stopPropagation()}>
      <span role='status' style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden',
        clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }}>{!active ? '活动已暂停'
        : session.checked?.complete ? '活动完成！'
        : session.checked ? `正确 ${session.checked.correctTargetIds.length} / ${config.targets.length}` : '拖动素材到空位'}</span>
      {/* 官方 `Completed()` 仅在全部热点填满后挂载 `CheckAnswerControl`；检查后立即移除。 */}
      {(pressing || (allFilled && !session.checked)) && <button type='button' data-matching-check
        disabled={!active} onClick={event => {
          event.stopPropagation()
          runCheck()
        }} style={{ position: 'absolute', left: '50%', top: 0,
        transform: 'translateX(-50%)', transformOrigin: '50% 50%',
        width: 194 * unit, height: 74 * unit, border: 0, padding: 0,
        cursor: active ? 'pointer' : 'default', pointerEvents: 'auto', color: '#ffffff',
        fontSize: 24 * unit, lineHeight: 1,
        animation: pressing ? 'matching-check-press 0.35s linear both' : undefined,
        background: `url(${generalAsset('checkanswerbackground.png')}) center / 100% 100% no-repeat` }}>检查答案</button>}
      {/* 官方 `ActivityResetControl`：79×82 mini reset 贴右边缘垂直居中，右边距 60 设计像素。 */}
      <button type='button' disabled={!active} aria-label='重新开始' title='重新开始' onClick={event => {
        event.stopPropagation()
        cancel(); clearTimers(); setPressing(false); setTipReady(false)
        playActivityAudio(definition, 'Reset')
        session.placements = {}; session.positions = {}; session.selectedId = null; session.checked = null; update()
      }} style={{ position: 'absolute', right: 60 * unit, top: '50%', transform: 'translateY(-50%)',
        border: 0, padding: 0, background: 'transparent', lineHeight: 0,
        cursor: active ? 'pointer' : 'default', pointerEvents: 'auto' }}>
        <img src={generalAsset('minireset.png')} alt='' draggable={false}
          style={{ width: 79 * unit, height: 82 * unit, display: 'block' }} />
        <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden',
          clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }}>重新开始</span>
      </button>
    </div>
  </div>
}

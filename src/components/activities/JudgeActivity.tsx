import { useEffect, useReducer, useState } from 'react'
import type { CSSProperties } from 'react'
import type { ActivityDefinition, JudgeRoleAssets } from '../../types'
import type { ActivityQuestion } from '../../enbx/activities/question-config'
import { advanceJudge, judgeSession, resetJudge, selectJudge, startJudge } from '../../viewer/activities/judge'
import { playActivityAudio, startActivityMusic, stopActivityMusic } from '../../viewer/activities/activity-audio'
import { ElementRenderer } from '../slide-renderer/ElementRenderer'

const BASE = (import.meta.env?.BASE_URL || '/').replace(/\/?$/, '/')
const judgeAsset = (name: string) => `${BASE}activity-ui/judge/${name}`
const generalAsset = (name: string) => `${BASE}activity-ui/general/${name}`

const BROWN = '#8C5233'
const GAME_TEXT = '#FBFFEE'
const JUDGE_TEXT = '#8E5333'
const FONT = '"Microsoft YaHei", "Microsoft YaHei UI", sans-serif'
const PANEL_WIDTH = 540

// 官方 `JudgeAnimationController.SelectAttackType` 按 `ActivityAttackType` 枚举顺序循环：
// Freeze → Thunder → Press（冻住 → 雷击 → 锤击）。
const ATTACK_TYPES = ['Frozen', 'Lighting', 'Hammer'] as const
type AttackType = typeof ATTACK_TYPES[number]

const overlayStyle: CSSProperties = {
  position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'auto',
  fontFamily: FONT, color: GAME_TEXT, userSelect: 'none', background: 'transparent'
}

function imageUrl(resourceMap: Record<string, string>, id: string | undefined) {
  return id ? resourceMap[id] : undefined
}

function roleName(definition: ActivityDefinition, side: 0 | 1) {
  return definition.judgeAssets?.roles[side]?.name || `第 ${side + 1} 组`
}

function roleHead(definition: ActivityDefinition, resourceMap: Record<string, string>, side: 0 | 1) {
  return imageUrl(resourceMap, definition.judgeAssets?.roles[side]?.head)
}

function roleFrameUrls(
  role: JudgeRoleAssets | undefined,
  resourceMap: Record<string, string>,
  frames: 'run' | 'win' | 'lost' | 'attack' | 'thunder'
) {
  return (role?.[frames] || []).map(id => resourceMap[id]).filter(Boolean)
}

function photoFrames(role: JudgeRoleAssets | undefined, resourceMap: Record<string, string>) {
  const images = roleFrameUrls(role, resourceMap, 'run')
  const fallback = imageUrl(resourceMap, role?.portrait)
  return images.length ? images : fallback ? [fallback] : []
}

function Sprite({ frames, interval, width, height, style }: {
  frames: string[]; interval: number; width: number; height: number; style?: CSSProperties
}) {
  const [index, setIndex] = useState(0)
  const key = frames.join('|')
  useEffect(() => {
    setIndex(0)
    if (frames.length < 2) return
    const timer = window.setInterval(() => setIndex(value => (value + 1) % frames.length), interval)
    return () => window.clearInterval(timer)
  }, [key, interval, frames.length])
  if (!frames.length) return null
  return <img src={frames[Math.min(index, frames.length - 1)]} alt='' draggable={false}
    style={{ width, height, objectFit: 'contain', display: 'block', ...style }} />
}

/** 取故事板里按固定间隔切换的一帧；超出帧数返回 null。 */
function effectFrame(folder: string, prefix: string, count: number, step: number, elapsed: number) {
  if (elapsed < 0) return null
  const index = Math.floor(elapsed / step)
  return index < count ? judgeAsset(`animation/${folder}/${prefix}${index}.png`) : null
}

/**
 * 官方 `JudgePlayerControl` 的攻击/受击故事板：按 `ActivityAttackType` 播放冻结、雷击、锤击
 * 的逐帧特效。偏移、尺寸与缓动取自 11451 的 `JudgePlayerControl.xaml`。
 */
function CombatEffect({ type, kind, elapsed, centerX, centerY }: {
  type: AttackType; kind: 'attack' | 'hit'; elapsed: number; centerX: number; centerY: number
}) {
  const Fx = ({ src, dx, dy, w, h }: { src: string | null; dx: number; dy: number; w: number; h: number }) =>
    src ? <img src={src} alt='' draggable={false}
      style={{ position: 'absolute', left: centerX + dx - w / 2, top: centerY + dy - h / 2,
        width: w, height: h, objectFit: 'contain', pointerEvents: 'none' }} /> : null

  if (kind === 'attack') {
    if (type === 'Frozen') {
      // ImageFrozenAttack：Margin 68/40，360×360 冰晶帧（90ms/帧，无限循环）。
      const index = elapsed < 0 ? 0 : Math.floor(elapsed / 90) % 10
      return <Fx src={judgeAsset(`animation/frozen/iceout${index}.png`)} dx={34} dy={-20} w={360} h={360} />
    }
    if (type === 'Lighting') {
      // 闪电柱在 0.85s 出现并保持末帧；雷球从 +98 以 PowerEase(7) 上飞 1000。
      const progress = Math.min(1, Math.max(0, elapsed) / 1000)
      const y = -1000 * progress ** 7
      const bolt = elapsed >= 850
        ? judgeAsset(`animation/thunder/lightingout${Math.min(3, Math.floor((elapsed - 850) / 100))}.png`)
        : null
      const ballIndex = Math.min(3, Math.max(0, Math.floor(elapsed / 100)))
      return <>
        <Fx src={bolt} dx={0} dy={-261} w={192} h={500} />
        <Fx src={judgeAsset(`animation/thunder/lightingballout${ballIndex}.png`)} dx={0} dy={49 + y} w={173} h={181} />
      </>
    }
    // Hammer：120×120 锤子从 +61 匀速上飞 1000，帧循环到 0.36s 后消失。
    const y = -1000 * Math.min(1, Math.max(0, elapsed) / 1000)
    return <Fx src={effectFrame('hammer', 'hammerout', 4, 90, elapsed)} dx={0} dy={61 + y} w={120} h={120} />
  }

  if (type === 'Frozen') {
    // StoryboardFrozenHit：左/中/右三列冰刺与冰球，延迟 200/0/400、每 900ms 循环。
    const columns = [
      { delay: 200, dx: -110, dy: -70 },
      { delay: 0, dx: 0, dy: 10 },
      { delay: 400, dx: 120, dy: -30 },
    ]
    const balls = [
      { delay: 600, dx: -110, endY: 0 },
      { delay: 400, dx: 0, endY: 100 },
      { delay: 800, dx: 120, endY: 60 },
    ]
    return <>
      {columns.map(column => {
        const phase = (elapsed - column.delay) % 900
        const src = elapsed >= column.delay && phase < 480
          ? effectFrame('frozen', 'icehit', 3, 80, phase) : null
        return <Fx key={`c${column.dx}`} src={src} dx={column.dx} dy={column.dy} w={120} h={220} />
      })}
      {balls.map(ball => {
        const local = elapsed - ball.delay
        const phase = local % 900
        const src = local >= 0 && phase <= 500 ? effectFrame('frozen', 'iceballhit', 5, 100, phase) : null
        const y = -1000 + 1000 * Math.min(1, Math.max(0, phase) / 400) ** 3
        return <Fx key={`b${ball.dx}`} src={src} dx={ball.dx} dy={ball.endY + y} w={200} h={200} />
      })}
    </>
  }

  if (type === 'Lighting') {
    // 雷球从 -1000 二次缓入落到 +100，击中特效在 0.8s 出现。
    const y = -1000 + 1000 * Math.min(1, Math.max(0, elapsed) / 800) ** 2
    const strike = elapsed >= 800 ? effectFrame('thunder', 'hitbylighting', 9, 100, elapsed - 800) : null
    return <>
      <Fx src={strike} dx={0} dy={-145} w={443} h={653} />
      {elapsed < 1200 && <Fx src={effectFrame('thunder', 'lightingballout', 3, 100, elapsed)}
        dx={0} dy={50 + y} w={173} h={181} />}
    </>
  }

  // Hammer：锤子从 -1000 三次缓入砸到 0，0.38s 后冒烟。
  const hammerY = -1000 + 1000 * Math.min(1, Math.max(0, elapsed) / 400) ** 3
  return <>
    <Fx src={judgeAsset('animation/hammer/hammerin.png')} dx={-36} dy={hammerY} w={302} h={281} />
    <Fx src={elapsed >= 380 ? effectFrame('hammer', 'hitbyhammer', 8, 70, elapsed - 380) : null}
      dx={-10} dy={-13} w={483} h={434} />
  </>
}

/** 官方 `SetQuestion`：内嵌元素拉伸到题文区；这里保持比例缩放到面板题文区。 */
function JudgeContent({ question, resourceMap }: { question: ActivityQuestion; resourceMap: Record<string, string> }) {
  const elements = question.contents
  if (!elements?.length) return <>{question.text}</>
  const left = Math.min(...elements.map(element => element.x))
  const top = Math.min(...elements.map(element => element.y))
  const width = Math.max(...elements.map(element => element.x + element.width)) - left
  const height = Math.max(...elements.map(element => element.y + element.height)) - top
  const scale = Math.min(460 / Math.max(1, width), 430 / Math.max(1, height))
  return <div data-judge-content='true' style={{ position: 'relative', width: width * scale, height: height * scale,
    pointerEvents: 'none' }}>
    {elements.map((element, index) => <ElementRenderer key={index}
      element={{ ...element, x: element.x - left, y: element.y - top }}
      scale={scale} resourceMap={resourceMap} slideIndex={0} currentIndex={0} />)}
  </div>
}

type Session = ReturnType<typeof judgeSession>

/** 官方 `JudgePlayerControl`：角色帧 + 选择/结果状态图标。 */
function JudgeRunner({ definition, resourceMap, session, side, index }: {
  definition: ActivityDefinition; resourceMap: Record<string, string>
  session: Session; side: 0 | 1; index: number
}) {
  const role = definition.judgeAssets?.roles[side]
  const player = session.players[side]
  const offset = player?.offset || 0
  const magic = (definition.questions?.length || 0) > 1 && index === (definition.questions?.length || 0) - 1
  const result = player?.result
  const feedbackElapsed = session.phase === 'feedback' ? Math.max(0, 2000 - session.remaining) : 0
  const delayElapsed = session.phase === 'delay' ? Math.max(0, 2000 - session.remaining) : 0
  // 官方攻击按题号循环 `Freeze → Thunder → Press`；有失败者时攻击延迟 1s 与受击对齐。
  const effectType = ATTACK_TYPES[index % ATTACK_TYPES.length]
  const hasLoser = session.players.some(other => other.result !== null && other.result !== 'correct')
  const effectDelay = result === 'correct' ? (hasLoser ? 1000 : 0) : 1000
  const effectDuration = result === 'correct'
    ? (effectType === 'Lighting' ? 1300 : 1000)
    : (effectType === 'Hammer' ? 1000 : 2200)
  const effectVisible = session.phase === 'feedback' && !!result
    && feedbackElapsed >= effectDelay && feedbackElapsed < effectDelay + effectDuration
  const finishedWinner = (session.state === 'finished' || session.state === 'finishing') && player
    ? player.score >= (session.players[1 - side]?.score ?? 0)
    : false
  const finishElapsed = session.state === 'finishing' ? Math.max(0, 2000 - session.remaining) : -1

  let frameKind: 'run' | 'win' | 'lost' | 'attack' = 'run'
  if (session.state === 'finished' || session.state === 'finishing') frameKind = finishedWinner ? 'win' : 'lost'
  else if (session.phase === 'feedback' && result) {
    if (result === 'correct') frameKind = feedbackElapsed < 880 ? 'attack' : 'win'
    else frameKind = 'lost'
  }
  let frames = roleFrameUrls(role, resourceMap, frameKind)
  const interval = frameKind === 'attack' ? 220 : 120
  if (!frames.length) frames = photoFrames(role, resourceMap)
  if (!frames.length && role?.freeze) frames = [resourceMap[role.freeze]].filter(Boolean)

  const choosing = session.state === 'running' && session.phase === 'answer'
    && player?.selected !== null && player?.selected !== undefined
  const chooseIcon = choosing
    ? judgeAsset(`judgeplayer/${player!.selected ? 'choosecorrect' : 'choosewrong'}${side === 0 ? 'left' : 'right'}.png`)
    : undefined
  const resultIcon = session.phase === 'feedback' && result
    ? judgeAsset(`judgeplayer/${result === 'correct' ? 'answercorrect' : result === 'timeout' ? 'timeout' : 'answerwrong'}${side === 0 ? 'left' : 'right'}.png`)
    : undefined
  const statusIcon = chooseIcon || resultIcon
  const statusLeft = side === 0 ? 560 : 1194
  const startBlock = session.state === 'running' && session.phase === 'countdown'
  const centerX = side === 0 ? 785 : 1135

  return <>
    <div style={{ position: 'absolute', left: centerX - 100, top: 420, width: 200, height: 240,
      transform: `translateY(${offset}px)`, transition: 'transform 2s ease-in-out' }}>
      <Sprite frames={frames} interval={interval} width={200} height={240} />
    </div>
    {startBlock && <div style={{ position: 'absolute', left: centerX - 77, top: 615, width: 154, height: 50,
      display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <img src={judgeAsset('startblock.png')} alt='' draggable={false}
        style={{ position: 'absolute', inset: 0, width: 154, height: 50 }} />
      <span style={{ position: 'relative', fontSize: 28, fontWeight: 700, color: '#D18E2F' }}>第 {side + 1} 组</span>
    </div>}
    {statusIcon && <img src={statusIcon} alt='' draggable={false}
      style={{ position: 'absolute', left: statusLeft, top: 352, width: resultIcon ? 118 : 166,
        height: resultIcon ? 106 : 90, objectFit: 'contain', pointerEvents: 'none' }} />}
    {effectVisible && <CombatEffect type={effectType} kind={result === 'correct' ? 'attack' : 'hit'}
      elapsed={feedbackElapsed - effectDelay} centerX={centerX} centerY={540 + offset} />}
    {magic && session.phase === 'delay' && delayElapsed >= 300 && delayElapsed < 640 &&
      <img src={judgeAsset(`animation/magic/buttonspecialeffect${Math.min(10, Math.floor((delayElapsed - 300) / 30))}.png`)}
      alt='' draggable={false}
      style={{ position: 'absolute', left: centerX - 184, top: 420 + offset, width: 369, height: 358,
        objectFit: 'contain', pointerEvents: 'none', opacity: 0.9 }} />}
    {finishElapsed >= 0 && finishElapsed < 2000 && finishedWinner &&
      <img src={judgeAsset(`animation/finishline/finishline${Math.floor(finishElapsed / 100) % 3}.png`)}
        alt='' draggable={false}
        style={{ position: 'absolute', left: centerX - 322, top: 540 + offset - 210 - 165,
          width: 644, height: 330, objectFit: 'contain', pointerEvents: 'none' }} />}
  </>
}

/** 官方 `JudgeAnswerPanel`：212 / * / 400 三段面板、白圆计时、题文与 182 按钮。 */
function JudgePanel({ definition, resourceMap, session, side, question, index, hidden, onAnswer }: {
  definition: ActivityDefinition; resourceMap: Record<string, string>; session: Session
  side: 0 | 1; question: ActivityQuestion; index: number; hidden: boolean
  onAnswer: (side: 0 | 1, answer: boolean) => void
}) {
  const player = session.players[side]
  const boards = definition.judgeAssets?.topicBoards || []
  const top = imageUrl(resourceMap, boards[0]) || judgeAsset('answerpanel/answerpanelbackgroundtop.jpg')
  const middle = imageUrl(resourceMap, boards[1]) || judgeAsset('answerpanel/answerpanelbackgroundmiddle.jpg')
  const bottom = imageUrl(resourceMap, boards[2]) || judgeAsset('answerpanel/answerpanelbackgroundbottom.jpg')
  const answering = session.state === 'running' && session.phase === 'answer'
  const remaining = session.remaining
  const intervalSeconds = Math.ceil((definition.judge?.interval || 7000) / 1000)
  // 题号提示/Ready-Go 阶段计时尚未启动，显示完整题时；反馈阶段归零。
  const seconds = session.phase === 'feedback' ? 0
    : session.phase === 'delay' || session.phase === 'countdown' ? intervalSeconds
    : Math.ceil(Math.max(0, remaining) / 1000)
  const warning = session.phase === 'answer' && remaining <= 3000 && remaining > 0
  const selected = player?.selected
  const result = session.phase === 'feedback' ? player?.result : null
  const border = result === 'correct' ? judgeAsset('judgerightborder.png')
    : result === 'wrong' || result === 'timeout' ? judgeAsset('judgewrongborder.png') : undefined
  const left = side === 0 ? 0 : 1920 - PANEL_WIDTH
  const answerLabel = result === 'correct' ? '回答正确' : result === 'timeout' ? '未作答，时间到' : '回答错误'

  return <div data-judge-player={side} style={{ position: 'absolute', left, top: 0, width: PANEL_WIDTH, height: 1080,
    opacity: hidden ? 0 : 1, pointerEvents: hidden ? 'none' : 'auto', transition: 'opacity 180ms ease' }}>
    <img src={top} alt='' draggable={false} style={{ position: 'absolute', left: 0, top: 0, width: PANEL_WIDTH, height: 212 }} />
    <img src={middle} alt='' draggable={false} style={{ position: 'absolute', left: 0, top: 212, width: PANEL_WIDTH, height: 468 }} />
    <img src={bottom} alt='' draggable={false} style={{ position: 'absolute', left: 0, top: 680, width: PANEL_WIDTH, height: 400 }} />

    <div style={{ position: 'absolute', left: (PANEL_WIDTH - 110) / 2, top: 26, width: 110, height: 110 }}>
      <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: '#FFFFFF' }} />
      {warning && <div key={`tip-${seconds}`} style={{ position: 'absolute', inset: 0, borderRadius: '50%',
        background: '#FFB5B5', animation: 'judge-timeout-tip 1s ease' }} />}
      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: 64, fontWeight: 700, color: '#EDAE36' }}>{seconds}</div>
    </div>

    <div style={{ position: 'absolute', left: 40, top: 212, width: 460, height: 468,
      display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
      textAlign: 'center', fontSize: 48, fontWeight: 700, color: '#FFFFFF', lineHeight: 1.25,
      whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
      <div style={{ maxHeight: 460, overflow: 'hidden' }}>
        <JudgeContent question={question} resourceMap={resourceMap} />
      </div>
    </div>

    <div style={{ position: 'absolute', left: 0, top: 680, width: PANEL_WIDTH, height: 400 }}>
      {[true, false].map((answer, option) => {
        const checked = selected === answer
        const src = answer
          ? judgeAsset(checked ? 'buttonright_checked.png' : 'buttonright_normal.png')
          : judgeAsset(checked ? 'buttonwrong_checked.png' : 'buttonwrong_normal.png')
        return <button key={String(answer)} type='button' aria-label={answer ? '正确' : '错误'}
          aria-pressed={checked} disabled={!answering}
          onClick={() => onAnswer(side, answer)}
          style={{ position: 'absolute', left: option === 0 ? 42 : 316, top: 98, width: 182, height: 182,
            padding: 0, border: 'none', background: 'transparent',
            cursor: answering ? 'pointer' : 'default',
            opacity: answering || checked ? 1 : 0.92,
            transform: checked ? 'scale(0.96)' : undefined,
            transition: 'transform 90ms ease, opacity 150ms ease' }}>
          <img src={src} alt='' draggable={false} style={{ width: 182, height: 182, display: 'block' }} />
        </button>
      })}
    </div>

    {border && <img key={`border-${index}-${result}`} src={border} alt='' draggable={false}
      style={{ position: 'absolute', left: 0, top: 0, width: PANEL_WIDTH, height: 1080,
        animation: 'judge-border-flash 0.86s ease-out both', pointerEvents: 'none' }} />}

    {result && <span role='status' style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden',
      clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }}>{answerLabel}</span>}
  </div>
}

/** 官方 `JudgeProgressControl`：1 / N、暂停按钮，以及每题开头的题号提示。 */
function JudgeProgress({ definition, session, onPause }: {
  definition: ActivityDefinition; session: Session; onPause: () => void
}) {
  const total = definition.questions?.length || 0
  const magic = total > 1 && session.index === total - 1
  // 官方 `StoryboardIndexTip` 总计 2 秒：0.5s 弹入、保持到 1.5s，再用 0.5s 缩小并上移 700。
  const showTip = session.state === 'running' && session.phase === 'delay'
  if (showTip) {
    const progress = Math.max(0, Math.min(1, (2000 - session.remaining) / 2000))
    const scale = progress < 0.25 ? progress / 0.25 : progress > 0.75 ? Math.max(0, (1 - progress) / 0.25) : 1
    const fly = progress <= 0.75 ? 0 : -700 * ((progress - 0.75) / 0.25) ** 2
    const opacity = progress < 0.25 ? progress / 0.25 : progress > 0.75 ? Math.max(0, (1 - progress) / 0.25) : 1
    return <div key={`tip-${session.index}`} style={{ position: 'absolute', left: (1920 - 456) / 2, top: 120,
      width: 456, height: 166, transform: `translateY(${fly}px) scale(${scale})`, transformOrigin: '50% 50%',
      opacity, pointerEvents: 'none' }}>
      {magic
        ? <img src={judgeAsset('progresscontrol/magictip.png')} alt='' draggable={false}
          style={{ width: 456, height: 166 }} />
        : <>
          <img src={judgeAsset('progresscontrol/background.png')} alt='' draggable={false}
            style={{ position: 'absolute', inset: 0, width: 456, height: 166 }} />
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center',
            justifyContent: 'center', fontSize: 72, fontWeight: 700, color: '#FFCE38' }}>
            第 {session.index + 1} 题
          </div>
        </>}
    </div>
  }
  if (session.state !== 'running') return null
  return <div style={{ position: 'absolute', left: (1920 - 286) / 2, top: 24, width: 286, height: 76 }}>
    <img src={judgeAsset('judgeprogressbackground.png')} alt='' draggable={false}
      style={{ position: 'absolute', inset: 0, width: 286, height: 76 }} />
    <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontSize: 48, fontWeight: 700, color: '#FFFFFF' }}>{session.index + 1} / {total}</div>
    <button type='button' aria-label='暂停活动' onClick={onPause}
      style={{ position: 'absolute', right: 8, top: 6, width: 60, height: 64, padding: 0,
        border: 'none', background: 'transparent', cursor: 'pointer' }}>
      <img src={generalAsset('pause.png')} alt='' draggable={false}
        style={{ width: 60, height: 64, objectFit: 'contain' }} />
    </button>
  </div>
}

/** 官方 `JudgeActivityStartControl`：788×488 卡片 + 主题 + 每题时间 + Play。 */
function JudgeStart({ definition, onStart }: { definition: ActivityDefinition; onStart: () => void }) {
  const interval = Math.round((definition.judge?.interval || 7000) / 1000)
  return <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.5)' }}>
    <div style={{ position: 'absolute', left: (1920 - 788) / 2, top: 296, width: 788, height: 488 }}>
      <img src={generalAsset('playbackground.png')} alt='' draggable={false}
        style={{ position: 'absolute', inset: 0, width: 788, height: 488 }} />
      <div style={{ position: 'absolute', left: 26, top: 32, width: 736, height: 296,
        display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', padding: 18,
        boxSizing: 'border-box', textAlign: 'center', fontSize: 64, fontWeight: 700, color: BROWN,
        lineHeight: 1.25, whiteSpace: 'pre-wrap' }}>
        {definition.judge?.title || '判断对错'}
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 55, textAlign: 'center',
        fontSize: 36, fontWeight: 700, color: BROWN }}>每题时间：{interval} 秒</div>
    </div>
    <button type='button' aria-label='开始' onClick={onStart}
      style={{ position: 'absolute', left: (1920 - 276) / 2, top: 818, width: 276, height: 286,
        padding: 0, border: 'none', background: 'transparent', cursor: 'pointer',
        animation: 'judge-start-pop 1s ease 0.45s both' }}>
      <img src={generalAsset('play.png')} alt='' draggable={false} style={{ width: 276, height: 286, display: 'block' }} />
    </button>
  </div>
}

/** 官方 `JudgeReadyGoTimeoutControl`：3-2-1 缩放 + G/O 合拢 + 爆炸。 */
function JudgeReadyGo({ elapsed }: { elapsed: number }) {
  const numbers: Array<{ value: number; start: number; image: string }> = [
    { value: 3, start: 0, image: judgeAsset('countdown3.png') },
    { value: 2, start: 600, image: judgeAsset('countdown2.png') },
    { value: 1, start: 1200, image: judgeAsset('countdown1.png') }
  ]
  const active = numbers.find(item => elapsed >= item.start && elapsed < item.start + 600)
  let numberScale = 0
  if (active) {
    const local = elapsed - active.start
    numberScale = local < 200 ? local / 200 : local < 400 ? 1 : Math.max(0, (600 - local) / 200)
  }
  const showGo = elapsed >= 2200 && elapsed < 3040
  const goIn = Math.max(0, Math.min(1, (elapsed - 2200) / 100))
  const goOut = Math.max(0, Math.min(1, (elapsed - 2540) / 500))
  const explodeIndex = elapsed >= 2300 && elapsed < 2540 ? Math.min(3, Math.floor((elapsed - 2300) / 80)) : -1
  return <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
    <div style={{ position: 'absolute', left: (1920 - 840) / 2, top: (1080 - 246) / 2, width: 840, height: 246,
      opacity: showGo ? Math.min(1, (elapsed - 2200) / 200) * (1 - goOut) : 0 }}>
      <img src={judgeAsset('countdownbackground.png')} alt='' draggable={false}
        style={{ width: 840, height: 246 }} />
    </div>
    {active && numberScale > 0 && <img src={active.image} alt={String(active.value)} draggable={false}
      style={{ position: 'absolute', left: (1920 - 168) / 2, top: (1080 - 205) / 2, width: 168, height: 205,
        transform: `scale(${numberScale})`, opacity: Math.min(1, numberScale * 2) }} />}
    {showGo && <>
      <img src={judgeAsset('countdowng.png')} alt='G' draggable={false}
        style={{ position: 'absolute', left: 810, top: (1080 - 141) / 2, width: 133, height: 141,
          transform: `translateX(${-260 * (1 - goIn)}px)`, opacity: 1 - goOut * 0.7 }} />
      <img src={judgeAsset('countdowno.png')} alt='O' draggable={false}
        style={{ position: 'absolute', left: 963, top: (1080 - 141) / 2, width: 196, height: 141,
          transform: `translateX(${260 * (1 - goIn)}px) scale(${1 + goOut * 0.5})`, opacity: 1 - goOut * 0.7 }} />
    </>}
    {explodeIndex >= 0 && <img src={judgeAsset(`countdownexplode${explodeIndex + 1}.png`)} alt='' draggable={false}
      style={{ position: 'absolute', left: (1920 - 640) / 2, top: (1080 - 464) / 2, width: 640, height: 464 }} />}
  </div>
}

/** 官方结束页 `JudgeActivityFinishControl` 的排行卡与查看答案。 */
function JudgeFinish({ definition, resourceMap, session, onReset, onReview }: {
  definition: ActivityDefinition; resourceMap: Record<string, string>; session: Session
  onReset: () => void; onReview: () => void
}) {
  const players = session.players
  const scores = [players[0]?.score || 0, players[1]?.score || 0]
  const tie = scores[0] === scores[1]
  const winner: 0 | 1 | null = tie ? null : scores[0] > scores[1] ? 0 : 1
  const order: Array<0 | 1> = winner === null ? [0, 1] : [winner, winner === 0 ? 1 : 0]
  const resultTip = (side: 0 | 1) => {
    if (tie) {
      const allCorrect = (players[0]?.wrong || 0) === 0 && (players[1]?.wrong || 0) === 0
      return allCorrect ? '全部答对，平局' : '平局'
    }
    if (side === winner) return `第 ${side + 1} 组获胜`
    const gap = Math.abs((players[side]?.right || 0) - (players[winner as 0 | 1]?.right || 0))
    return gap <= 1 ? '惜败' : '再接再厉'
  }
  return <div style={{ position: 'absolute', inset: 0 }}>
    <img src={judgeAsset('finishcontrol/finishcontrolbackground.jpg')} alt='' draggable={false}
      style={{ position: 'absolute', inset: 0, width: 1920, height: 1080, objectFit: 'cover' }} />
    <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.4)' }} />
    <div style={{ position: 'absolute', left: (1920 - 1464) / 2, top: 0, display: 'flex' }}>
      {order.map((side, position) => {
        const soleWinner = !tie && position === 0
        const head = roleHead(definition, resourceMap, side)
        return <div key={side} style={{ position: 'relative', width: 552, height: 816, margin: '0 90px',
          animation: 'judge-rank-in 0.45s ease' }}>
          {soleWinner && <img src={generalAsset('winspecialeffects.png')} alt='' draggable={false}
            style={{ position: 'absolute', left: (552 - 421) / 2, top: 0, width: 421, height: 421,
              animation: 'judge-spin 3s linear infinite' }} />}
          <img src={generalAsset('rankitembackground.png')} alt='' draggable={false}
            style={{ position: 'absolute', left: 0, top: 214, width: 552, height: 602 }} />
          {tie ? <img src={generalAsset('tiehead.png')} alt='' draggable={false}
            style={{ position: 'absolute', left: (552 - 372) / 2, top: 78, width: 372, height: 186 }} />
            : soleWinner ? <img src={generalAsset('winhead.png')} alt='' draggable={false}
              style={{ position: 'absolute', left: (552 - 372) / 2, top: 66, width: 372, height: 198 }} /> : null}
          {head && <img src={head} alt='' draggable={false}
            style={{ position: 'absolute', left: (552 - 152) / 2, top: 270, width: 152, height: 152,
              objectFit: 'contain' }} />}
          <div style={{ position: 'absolute', left: 0, top: 428, width: 552, height: 60,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 40, fontWeight: 700, color: JUDGE_TEXT }}>{roleName(definition, side)}</div>
          <div style={{ position: 'absolute', left: 0, top: 488, width: 552, height: 88,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 40, fontWeight: 700, color: JUDGE_TEXT, opacity: 0.7 }}>{resultTip(side)}</div>
          <div style={{ position: 'absolute', left: (552 - 490) / 2, top: 584, width: 490, height: 190,
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
            fontSize: 48, color: JUDGE_TEXT, lineHeight: 1.15 }}>
            <div style={{ margin: '8px 0' }}>答对 {players[side]?.right || 0} 题</div>
            <div style={{ margin: '8px 0' }}>答错 {players[side]?.wrong || 0} 题</div>
          </div>
        </div>
      })}
    </div>
    <div style={{ position: 'absolute', left: 0, right: 0, top: 850, display: 'flex', justifyContent: 'center',
      opacity: 0, animation: 'judge-buttons-in 0.6s ease 0.45s forwards' }}>
      <button type='button' aria-label='查看答案' onClick={onReview}
        style={{ width: 130, height: 130, margin: '0 45px', padding: 0, border: 'none',
          background: 'transparent', cursor: 'pointer' }}>
        <img src={generalAsset('result.png')} alt='' draggable={false}
          style={{ width: 130, height: 130, objectFit: 'contain' }} />
      </button>
      <button type='button' aria-label='重新开始' onClick={onReset}
        style={{ width: 130, height: 130, margin: '0 45px', padding: 0, border: 'none',
          background: 'transparent', cursor: 'pointer' }}>
        <img src={generalAsset('reset.png')} alt='' draggable={false}
          style={{ width: 130, height: 130, objectFit: 'contain' }} />
      </button>
    </div>
  </div>
}

function JudgeReview({ definition, resourceMap, onBack, onReset }: {
  definition: ActivityDefinition; resourceMap: Record<string, string>
  onBack: () => void; onReset: () => void
}) {
  const [tab, setTab] = useState<'title' | 'answer'>('title')
  const questions = definition.questions || []
  const panelLeft = 288
  const panelTop = 51
  return <div style={{ position: 'absolute', inset: 0 }}>
    <img src={judgeAsset('finishcontrol/finishcontrolbackground.jpg')} alt='' draggable={false}
      style={{ position: 'absolute', inset: 0, width: 1920, height: 1080, objectFit: 'cover' }} />
    <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.4)' }} />
    <div style={{ position: 'absolute', left: panelLeft, top: panelTop, width: 1344, height: 978 }}>
      <img src={judgeAsset('finishcontrol/answerpanelbackground.png')} alt='' draggable={false}
        style={{ position: 'absolute', inset: 0, width: 1344, height: 978 }} />
      <div style={{ position: 'absolute', left: 0, top: 0, width: 1344, height: 110,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: 64, fontWeight: 700, color: JUDGE_TEXT }}>查看答案</div>
      <div style={{ position: 'absolute', left: 100, top: 140, fontSize: 48, fontWeight: 700, color: JUDGE_TEXT }}>
        {tab === 'title' ? '题目' : '玩家作答'}
      </div>
      <div style={{ position: 'absolute', right: 100, top: 140, fontSize: 48, fontWeight: 700, color: JUDGE_TEXT }}>答案</div>
      <div style={{ position: 'absolute', left: (1344 - 1278) / 2, top: 198, width: 1278, height: 640,
        overflowY: 'auto', padding: '6px 0 0' }}>
        {questions.map((question, index) => {
          const answerTrue = question.options.find(option => option.correct)?.id === 'true'
          return <div key={question.id} style={{ position: 'relative', minHeight: 98, margin: '0 15px 8px',
            display: 'flex', alignItems: 'center', boxSizing: 'border-box' }}>
            <img src={generalAsset('answeritembackground.png')} alt='' draggable={false}
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
            {tab === 'answer' && <div style={{ position: 'relative', width: 280, display: 'flex',
              alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              {[0, 1].map(side => {
                const head = roleHead(definition, resourceMap, side as 0 | 1)
                return head && <img key={side} src={head} alt='' draggable={false}
                  style={{ width: 98, height: 98, marginLeft: side === 0 ? 0 : 40,
                    objectFit: 'contain', flexShrink: 0 }} />
              })}
            </div>}
            <span style={{ position: 'relative', flex: 1, margin: '18px 0 18px 50px', fontSize: 40,
              color: JUDGE_TEXT, lineHeight: '60px', maxHeight: 220, overflow: 'hidden',
              overflowWrap: 'anywhere' }}>{index + 1}、{question.text}</span>
            <img src={generalAsset(answerTrue ? 'answerright.png' : 'answerwrong.png')} alt='' draggable={false}
              style={{ position: 'relative', width: 58, height: 44, objectFit: 'contain',
                marginRight: 68, flexShrink: 0 }} />
          </div>
        })}
      </div>
      <div style={{ position: 'absolute', left: (1344 - 522) / 2, top: 850, width: 522, height: 81 }}>
        <img src={generalAsset('answerstabbackground.png')} alt='' draggable={false}
          style={{ position: 'absolute', left: 0, top: 0, width: 522, height: 81 }} />
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <button type='button' onClick={() => setTab('title')} aria-pressed={tab === 'title'}
            style={{ padding: 0, border: 'none', background: 'transparent', cursor: 'pointer' }}>
            <img src={generalAsset(tab === 'title' ? 'titleselected.png' : 'titleunselected.png')} alt='题目'
              draggable={false} style={{ display: 'block', width: tab === 'title' ? 256 : 121,
                height: tab === 'title' ? 81 : 28, objectFit: 'contain' }} />
          </button>
          <button type='button' onClick={() => setTab('answer')} aria-pressed={tab === 'answer'}
            style={{ padding: 0, border: 'none', background: 'transparent', cursor: 'pointer', marginLeft: 10 }}>
            <img src={generalAsset(tab === 'answer' ? 'answerselected.png' : 'answerunselected.png')} alt='答案'
              draggable={false} style={{ display: 'block', width: tab === 'answer' ? 256 : 121,
                height: tab === 'answer' ? 81 : 28, objectFit: 'contain' }} />
          </button>
        </div>
      </div>
    </div>
    <div style={{ position: 'absolute', left: panelLeft + 1344 + 80, top: (1080 - 320) / 2,
      width: 120, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <button type='button' aria-label='返回排名' onClick={onBack}
        style={{ width: 120, height: 120, margin: '0 0 40px', padding: 0, border: 'none',
          background: 'transparent', cursor: 'pointer' }}>
        <img src={generalAsset('buttonback_normal.png')} alt='' draggable={false}
          style={{ width: 120, height: 120, objectFit: 'contain' }} />
      </button>
      <button type='button' aria-label='重新开始' onClick={onReset}
        style={{ width: 120, height: 120, margin: 0, padding: 0, border: 'none',
          background: 'transparent', cursor: 'pointer' }}>
        <img src={generalAsset('reset.png')} alt='' draggable={false}
          style={{ width: 120, height: 120, objectFit: 'contain' }} />
      </button>
    </div>
  </div>
}

export function JudgeActivity({ definition, active, width, height, resourceMap }: {
  definition: ActivityDefinition; active: boolean; width: number; height: number
  resourceMap: Record<string, string>
}) {
  const [, refresh] = useReducer(value => value + 1, 0)
  const [reviewing, setReviewing] = useState(false)
  const session = judgeSession(definition)
  const questions = definition.questions || []
  const scale = width / 1920
  const stageHeight = scale > 0 ? height / scale : 1080
  const state = session.state
  const phase = session.phase
  const questionsTotal = questions.length
  const questionIndex = Math.min(session.index, Math.max(0, questionsTotal - 1))
  const question = questions[questionIndex]
  const inCountdown = state === 'running' && phase === 'countdown'

  // 切出放映或窗口失焦时暂停，和官方 ActivityPauseControl 一致。
  useEffect(() => {
    const pause = () => {
      const current = judgeSession(definition)
      if (current.state === 'running') {
        current.state = 'paused'
        refresh()
      }
    }
    if (!active) pause()
    window.addEventListener('blur', pause)
    document.addEventListener('visibilitychange', pause)
    return () => {
      pause()
      window.removeEventListener('blur', pause)
      document.removeEventListener('visibilitychange', pause)
    }
  }, [definition, active])

  // Ready-Go 音效：官方 Ready() 后播放。
  useEffect(() => {
    if (!active || !inCountdown) return
    playActivityAudio(definition, 'ReadyGo')
  }, [definition, active, inCountdown])

  // 官方 Ready/PlayActivity 循环背景音乐，结束后停止。
  useEffect(() => {
    if (!active || (state !== 'running' && state !== 'paused')) {
      stopActivityMusic()
      return
    }
    startActivityMusic(definition, 'BackgroundMusic', 0.35)
  }, [definition, active, state])

  useEffect(() => () => stopActivityMusic(), [definition])

  // 50ms 节拍推进 Ready-Go、答题倒计时、攻击反馈与末题冲线；同时触发官方音效。
  useEffect(() => {
    if (!active || (state !== 'running' && state !== 'finishing')) return
    let last = performance.now()
    let prev = { phase: session.phase, index: session.index, remaining: session.remaining, state: session.state }
    const timer = window.setInterval(() => {
      const now = performance.now()
      const elapsed = now - last
      last = now
      const current = judgeSession(definition)
      const beforeRemaining = current.remaining
      advanceJudge(definition, elapsed)
      if (prev.phase === 'countdown' && current.phase === 'delay') {
        playActivityAudio(definition, 'ComeOnFight')
      }
      if (prev.phase === 'answer' && current.phase === 'answer') {
        const beforeSeconds = Math.ceil(beforeRemaining / 1000)
        const afterSeconds = Math.ceil(current.remaining / 1000)
        if (beforeRemaining > 0 && current.remaining > 0 && current.remaining <= 3000
          && afterSeconds < beforeSeconds) playActivityAudio(definition, 'QuestionCountingDown')
      }
      if (prev.phase === 'answer' && current.phase === 'feedback') {
        if (current.players.some(player => player.result === 'timeout')) {
          playActivityAudio(definition, 'QuestionCountDownEnd')
        }
        const magic = questionsTotal > 1 && prev.index === questionsTotal - 1
        playBattleAudio(definition, current, prev.index, magic)
      }
      if (prev.phase === 'feedback' && current.phase === 'delay' && current.state === 'running') {
        const nextMagic = questionsTotal > 1 && current.index === questionsTotal - 1
        if (nextMagic) playActivityAudio(definition, 'MagicQuestionShow')
      }
      if (prev.state !== 'finished' && current.state === 'finished') {
        stopActivityMusic()
        playActivityAudio(definition, 'Fireworks')
        playActivityAudio(definition, 'ActivityFinish')
      }
      prev = { phase: current.phase, index: current.index, remaining: current.remaining, state: current.state }
      refresh()
    }, 50)
    return () => window.clearInterval(timer)
  }, [definition, active, state])

  if (!active) return null

  const handleStart = () => {
    startJudge(definition)
    setReviewing(false)
    refresh()
  }
  const handleReset = () => {
    resetJudge(definition)
    setReviewing(false)
    stopActivityMusic()
    refresh()
  }
  const handlePause = () => {
    if (state === 'running') {
      session.state = 'paused'
      refresh()
    }
  }
  const handleResume = () => {
    session.state = 'running'
    refresh()
  }
  const handleAnswer = (side: 0 | 1, answer: boolean) => {
    if (state !== 'running' || phase !== 'answer') return
    selectJudge(definition, side, answer)
    playActivityAudio(definition, 'AnswerButtonClick')
    refresh()
  }

  const hasPlayers = session.players.length >= 2
  const fallbackOrder = questions.map((_, index) => index)

  return <section aria-label='判断对错' data-activity-canvas='Judge' data-activity-control='true' data-prevent-swipe='true'
    style={overlayStyle} onClick={event => event.stopPropagation()} onPointerDown={event => event.stopPropagation()}>
    <style>{`
      @keyframes judge-runway { from { transform: translateY(0); } to { transform: translateY(-360px); } }
      @keyframes judge-timeout-tip { 0% { opacity: 0; } 50% { opacity: 1; } 100% { opacity: 0; } }
      @keyframes judge-border-flash {
        0% { opacity: 0; } 8% { opacity: 1; } 16% { opacity: .5; } 24% { opacity: 1; }
        32% { opacity: .6; } 40% { opacity: 1; } 48% { opacity: .7; } 56% { opacity: 1; }
        66% { opacity: .6; } 76% { opacity: 1; } 88% { opacity: .5; } 100% { opacity: 1; }
      }
      @keyframes judge-start-pop { 0% { opacity: 0; transform: scale(.9); } 33% { opacity: 1; transform: scale(1); } 66% { transform: scale(.9); } 100% { opacity: 1; transform: scale(1); } }
      @keyframes judge-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
      @keyframes judge-rank-in { from { opacity: 0; transform: translateY(-900px); } 83% { opacity: 1; transform: translateY(20px); } to { opacity: 1; transform: translateY(0); } }
      @keyframes judge-buttons-in { to { opacity: 1; } }
    `}</style>
    <div style={{ position: 'absolute', left: 0, top: 0, width: 1920, height: stageHeight,
      transform: `scale(${scale})`, transformOrigin: 'top left' }}>
      {/* 官方跑道：920 宽、6 段 360 高、4 秒滚动一轮。 */}
      <div style={{ position: 'absolute', left: 500, top: 0, width: 920, height: 1080, overflow: 'hidden' }}>
        <div style={{ position: 'absolute', left: 0, top: -360, width: 920, height: 2520,
          animation: state === 'running' || state === 'finishing' ? 'judge-runway 0.67s linear infinite' : undefined }}>
          {Array.from({ length: 7 }, (_, index) => {
            const normal = imageUrl(resourceMap, definition.judgeAssets?.runway[1])
            return normal ? <img key={index} src={normal} alt='' draggable={false}
              style={{ position: 'absolute', left: 0, top: index * 360, width: 920, height: 360 }} /> : null
          })}
          {imageUrl(resourceMap, definition.judgeAssets?.runway[0]) &&
            <img src={imageUrl(resourceMap, definition.judgeAssets?.runway[0])} alt='' draggable={false}
              style={{ position: 'absolute', left: 0, top: 360, width: 920, height: 360 }} />}
        </div>
      </div>

      {hasPlayers && [0, 1].map(side => <JudgeRunner key={side} definition={definition} resourceMap={resourceMap}
        session={session} side={side as 0 | 1} index={questionIndex} />)}

      {question && [0, 1].map(side => {
        const current = session.players[side]
        const order = current?.order?.length ? current.order : fallbackOrder
        const shown = questions[order[Math.min(session.index, Math.max(0, order.length - 1))]] || question
        return <JudgePanel key={side} definition={definition} resourceMap={resourceMap} session={session}
          side={side as 0 | 1} question={shown} index={session.index} hidden={state === 'ready'}
          onAnswer={handleAnswer} />
      })}

      {state !== 'ready' && <JudgeProgress definition={definition} session={session} onPause={handlePause} />}

      {state === 'ready' && <JudgeStart definition={definition} onStart={handleStart} />}
      {inCountdown && <JudgeReadyGo elapsed={Math.max(0, 3000 - session.remaining)} />}

      {state === 'paused' && <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.45)',
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ width: 520, padding: '36px 60px', borderRadius: 26, background: '#F7E4B8',
          border: '6px solid #DEAE55', textAlign: 'center', boxShadow: '0 8px 20px rgba(0,0,0,0.25)' }}>
          <div style={{ fontSize: 48, fontWeight: 700, color: BROWN, marginBottom: 26 }}>活动已暂停</div>
          <div style={{ display: 'flex', gap: 24, justifyContent: 'center' }}>
            <button type='button' onClick={handleResume}
              style={{ padding: '14px 40px', border: '3px solid #DEAE55', borderRadius: 14, background: '#F0D58A',
                color: BROWN, fontSize: 32, fontWeight: 700, cursor: 'pointer', fontFamily: FONT }}>继续</button>
            <button type='button' onClick={handleReset}
              style={{ padding: '14px 40px', border: '3px solid #DEAE55', borderRadius: 14, background: '#F0D58A',
                color: BROWN, fontSize: 32, fontWeight: 700, cursor: 'pointer', fontFamily: FONT }}>重新开始</button>
          </div>
        </div>
      </div>}

      {state === 'finished' && (reviewing
        ? <JudgeReview definition={definition} resourceMap={resourceMap}
          onBack={() => setReviewing(false)} onReset={handleReset} />
        : <JudgeFinish definition={definition} resourceMap={resourceMap} session={session}
          onReset={handleReset} onReview={() => setReviewing(true)} />)}
    </div>
  </section>
}

/** 官方 `JudgeAnimationController` 的攻击序列：胜者攻击、败者受击、失败者回位。 */
function playBattleAudio(definition: ActivityDefinition, session: Session, index: number, magic: boolean) {
  const attackType: AttackType = ATTACK_TYPES[index % ATTACK_TYPES.length]
  const attackKey = attackType === 'Hammer' ? 'HammerAttack'
    : attackType === 'Lighting' ? 'LightingAttack' : 'FrozenAttack'
  const hitKey = attackType === 'Hammer' ? 'HammerHit'
    : attackType === 'Lighting' ? 'LightingHit' : 'FrozenHit'
  const correct = session.players.filter(player => player.result === 'correct')
  const wrong = session.players.filter(player => player.result !== 'correct')
  // 有失败者时官方延迟 1s 播放胜者攻击与失败者受击，和角色 1s 后的攻击状态对齐。
  const playAttack = () => {
    for (let i = 0; i < correct.length; i++) {
      playActivityAudio(definition, 'WinnerAttack')
      playActivityAudio(definition, attackKey)
    }
    // 无失败者时官方播放 Amazing；有失败者改由黑场过渡。
    if (correct.length && !wrong.length) playActivityAudio(definition, 'Amazing')
  }
  if (wrong.length) window.setTimeout(playAttack, 1000)
  else playAttack()
  if (wrong.length) {
    window.setTimeout(() => playActivityAudio(definition, hitKey), 1000)
    window.setTimeout(() => playActivityAudio(definition, 'LoserComeBack'), 2500)
  }
  if (magic && correct.length) {
    window.setTimeout(() => playActivityAudio(definition, 'PlayerSpeedLine'), 2000)
  }
}

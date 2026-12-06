import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import type { ActivityDefinition, ActivityElement, SlideElement } from '../../types'
import type { useActivityPlayback } from '../../viewer/activities/useActivityPlayback'
import { playActivityAudio } from '../../viewer/activities/activity-audio'
import {
  CLASSIFY_READY_GO_MS, beginClassifyPlaying, classifyClock, classifyElapsed, classifyGame,
  classifyHighestScore, classifyPlayerName, dismissClassifyCombo, pauseClassifyGame,
  resumeClassifyGame, startClassifyReadyGo
} from '../../viewer/activities/classify-game'
import { ActivityElementRenderer } from './ActivityElementRenderer'

const BASE = (import.meta.env?.BASE_URL || '/').replace(/\/?$/, '/')
const classifyAsset = (name: string) => `${BASE}activity-ui/classify/${name}`
const generalAsset = (name: string) => `${BASE}activity-ui/general/${name}`

const BROWN = '#8C5233'
const GAME_TEXT = '#FBFFEE'
const FONT = '"Microsoft YaHei", "Microsoft YaHei UI", sans-serif'

const srOnly: CSSProperties = { position: 'absolute', width: 1, height: 1, overflow: 'hidden',
  clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }

const overlay: CSSProperties = { position: 'absolute', inset: 0, zIndex: 30, overflow: 'hidden',
  background: '#00000066', pointerEvents: 'auto', fontFamily: FONT, userSelect: 'none' }

const buttonStyle: CSSProperties = { border: 0, padding: 0, background: 'transparent',
  cursor: 'pointer', pointerEvents: 'auto' }

/** 官方 `AutoScaleDecorator DesiredSlideSize="1920,1080"`：按幻灯片宽度缩放设计坐标。 */
function DesignLayer({ width, height, children }: {
  width: number; height: number; children: ReactNode
}) {
  const scale = width > 0 ? width / 1920 : 1
  return <div style={{ position: 'absolute', left: 0, top: 0, width: 1920,
    height: scale > 0 ? height / scale : 1080, transform: `scale(${scale})`, transformOrigin: 'top left' }}>
    {children}
  </div>
}

const resetStyle: CSSProperties = { border: 0, padding: 0, background: 'transparent',
  cursor: 'pointer', pointerEvents: 'auto' }

function materialIndex(elements: SlideElement[], definition: ActivityDefinition) {
  const map = new Map<string, ActivityElement>()
  for (const element of elements) {
    if (element.type === 'activity' && element.activityId === definition.id && element.role === 'material') {
      map.set(element.id, element)
    }
  }
  return map
}

function categoryTitle(categoryId: string, name: string, elements: SlideElement[]) {
  if (name) return name
  const container = elements.find(element => element.id === categoryId && element.type === 'activity')
  if (container && container.type === 'activity' && container.text) {
    return container.text.textLines.flatMap(line => line.textRuns.map(run => run.text)).join('').trim()
  }
  return ''
}

/** 官方结束页把素材按保存尺寸等比放进固定宽度的 Viewbox：只缩小过宽内容、不放大。 */
function MaterialItem({ element, width, minimumHeight, stretchText = false, resourceMap }: {
  element?: ActivityElement; width: number; minimumHeight: number; stretchText?: boolean
  resourceMap: Record<string, string>
}) {
  if (!element) return null
  const naturalWidth = Math.max(1, element.width)
  const isImage = element.background?.type === 'image'
  // 超级分类的纯文字素材按卡片宽度重排、字号不变；图片与经典分类保持原始尺寸，仅在过宽时缩小。
  const stretch = !isImage && stretchText
  const scale = stretch ? 1 : Math.min(1, width / naturalWidth)
  const renderWidth = Math.max(1, stretch ? width : naturalWidth * scale)
  const renderHeight = Math.max(1, element.height * scale)
  const text = stretch && element.text
    ? { ...element.text, width: Math.max(1, width - element.strokeThickness * 2) }
    : element.text
  return <div style={{ width, minHeight: minimumHeight, display: 'flex', alignItems: 'center',
    justifyContent: 'center', pointerEvents: 'none' }}>
    <div style={{ position: 'relative', width: renderWidth, height: renderHeight }}>
      <ActivityElementRenderer element={{ ...element, x: 0, y: 0, width: renderWidth, height: renderHeight, text } as ActivityElement}
        scale={scale} resourceMap={resourceMap} slideIndex={0} currentIndex={0} isEditMode={false} />
    </div>
  </div>
}

function ResetButton({ scale = 1, onReset, label }: {
  scale?: number; onReset: () => void; label?: string
}) {
  return <button type='button' aria-label={label || '重新开始'} title={label || '重新开始'}
    onClick={onReset} style={resetStyle}>
    <img src={generalAsset('reset.png')} alt='' draggable={false}
      style={{ width: 232 * scale, height: 240 * scale, display: 'block' }} />
  </button>
}

/** 官方 `ClassifyActivityFinishedControl` 的答案回顾：左右两张 696×780 容器背景。 */
function ClassifyAnswerPanels({ definition, elements, resourceMap, width, height, footer, completed }: {
  definition: ActivityDefinition; elements: SlideElement[]; resourceMap: Record<string, string>
  width: number; height: number; footer: ReactNode; completed: string
}) {
  const materials = materialIndex(elements, definition)
  // 官方 `ClassifyActivityFinishedControl` 固定只渲染前两个分类（Left/RightTitle = Classifies[0]/[1]）。
  const categories = definition.categories.slice(0, 2)
  return <div style={overlay} data-activity-completed={completed}
    onClick={event => event.stopPropagation()} onPointerDown={event => event.stopPropagation()}>
    <DesignLayer width={width} height={height}>
    <div style={{ position: 'absolute', left: '50%', top: 0, transform: 'translateX(-50%)' }}>
      <div style={{ animation: 'classify-finished-in 0.5s cubic-bezier(0.215, 0.61, 0.355, 1) both' }}>
        <div style={{ position: 'relative', display: 'flex', gap: 160 }}>
          {categories.map(category => <div key={category.id} style={{ position: 'relative', width: 696, height: 780 }}>
            <img src={classifyAsset('classifyactivityfinishedbackground.png')} alt='' draggable={false}
              style={{ position: 'absolute', inset: 0, width: 696, height: 780 }} />
            <div style={{ position: 'absolute', left: 0, top: 0, width: 696, height: 102, display: 'flex',
              alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
              <div style={{ width: 287, maxHeight: 102, overflow: 'hidden',
                fontSize: 36, fontWeight: 700, lineHeight: 1.15, color: BROWN, textAlign: 'center',
                overflowWrap: 'anywhere' }}>
                {categoryTitle(category.id, category.name, elements)}
              </div>
            </div>
            <div style={{ position: 'absolute', left: 0, top: 102, width: 696, height: 668,
              display: 'flex', justifyContent: 'center' }}>
              <div style={{ width: 660, height: '100%', overflowY: 'auto', overflowX: 'hidden' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignContent: 'flex-start' }}>
                  {category.items.map(item => <div key={item.id} style={{ width: 214, margin: '5px 58px' }}>
                    <MaterialItem element={materials.get(item.id)} width={214} minimumHeight={214}
                      resourceMap={resourceMap} />
                  </div>)}
                </div>
              </div>
            </div>
          </div>)}
        </div>
        <div style={{ display: 'flex', justifyContent: 'center' }}>{footer}</div>
      </div>
    </div>
    </DesignLayer>
  </div>
}

/** 官方 Classical 完成页：两张容器背景 + 大号 reset。 */
function ClassifyFinished({ definition, elements, resourceMap, width, height, onReset }: {
  definition: ActivityDefinition; elements: SlideElement[]; resourceMap: Record<string, string>
  width: number; height: number; onReset: () => void
}) {
  return <ClassifyAnswerPanels definition={definition} elements={elements} resourceMap={resourceMap}
    width={width} height={height} completed='Classify'
    footer={<ResetButton onReset={onReset} />} />
}

const resultWidths: Record<number, number> = { 1: 542, 2: 464, 3: 344, 4: 284, 5: 284, 6: 240, 7: 195, 8: 165 }
function resultWidth(count: number) { return resultWidths[count] || 165 }

function LeftBubble() {
  return <svg aria-hidden='true' viewBox='0 0 15 16' style={{ width: 16, height: 16, display: 'block' }}>
    <path fill='#ffffff' d='M5 10C2.24 10 0 7.76 0 5S2.24 0 5 0s5 2.24 5 5-2.24 5-5 5zM12 16c-1.66 0-3-1.34-3-3s1.34-3 3-3 3 1.34 3 3-1.34 3-3 3z' />
  </svg>
}

function RightBubble() {
  return <svg aria-hidden='true' viewBox='0 0 15 16' style={{ width: 16, height: 16, display: 'block' }}>
    <path fill='#ffffff' d='M10 10c2.76 0 5-2.24 5-5S12.76 0 10 0 5 2.24 5 5s2.24 5 5 5zM3 16c-1.66 0-3-1.34-3-3s1.34-3 3-3 3 1.34 3 3-1.34 3-3 3z' />
  </svg>
}

/** 官方 `SuperClassifyActivityFinishedControl`：每个分类一张 716 高的白底卡片，绿色气泡标题。 */
function SuperClassifyFinished({ definition, elements, resourceMap, width, height, onReset }: {
  definition: ActivityDefinition; elements: SlideElement[]; resourceMap: Record<string, string>
  width: number; height: number; onReset: () => void
}) {
  const materials = materialIndex(elements, definition)
  const itemWidth = resultWidth(definition.categories.length)
  return <div style={overlay} data-activity-completed='SuperClassify'
    onClick={event => event.stopPropagation()} onPointerDown={event => event.stopPropagation()}>
    <DesignLayer width={width} height={height}>
    <div style={{ position: 'absolute', left: '50%', top: 0, transform: 'translateX(-50%)' }}>
      <div style={{ animation: 'classify-finished-in 0.5s cubic-bezier(0.215, 0.61, 0.355, 1) both' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', marginBottom: 46 }}>
          {definition.categories.map(category => <div key={category.id} style={{ width: itemWidth,
            height: 716, margin: '0 10px', display: 'flex', flexDirection: 'column' }}>
            <div style={{ position: 'relative', minHeight: 73, maxHeight: 142, boxSizing: 'border-box',
              borderRadius: '20px 20px 0 0', overflow: 'hidden', display: 'flex', alignItems: 'center',
              background: 'linear-gradient(180deg, #C0F28B 0%, #B6EF78 100%)' }}>
              <div style={{ position: 'absolute', left: 8, top: 8 }}><LeftBubble /></div>
              <div style={{ position: 'absolute', right: 8, top: 8 }}><RightBubble /></div>
              <div style={{ width: itemWidth - 48, maxHeight: 142, margin: '0 auto', padding: '2px 0',
                boxSizing: 'border-box', overflowY: 'auto', fontSize: 36, fontWeight: 700,
                lineHeight: 1.15, color: BROWN, textAlign: 'center', overflowWrap: 'anywhere' }}>
                {categoryTitle(category.id, category.name, elements)}
              </div>
            </div>
            <div style={{ flex: 1, minHeight: 0, background: '#ffffff', borderRadius: '0 0 20px 20px',
              padding: '16px 0', overflowY: 'auto', overflowX: 'hidden', textAlign: 'center' }}>
              {category.items.map(item => <div key={item.id} style={{ margin: '8px 20px' }}>
                <MaterialItem element={materials.get(item.id)} width={itemWidth} minimumHeight={0}
                  stretchText resourceMap={resourceMap} />
              </div>)}
            </div>
          </div>)}
        </div>
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <ResetButton onReset={onReset} />
        </div>
      </div>
    </div>
    </DesignLayer>
  </div>
}

/* ------------------------------------------------------------------ *
 * Fighting（ClassifyGameController）                                  *
 * ------------------------------------------------------------------ */

/** 官方 `ClassifyActivityStartControl`：40% 黑遮罩 + 786×402 面板 + 276×286 开始键。 */
function FightingStart({ playerName, playerNumber, highestScore, width, height, onStart }: {
  playerName: string; playerNumber: number; highestScore: number
  width: number; height: number; onStart: () => void
}) {
  return <div style={{ ...overlay }} data-classify-start='true'
    onClick={event => event.stopPropagation()} onPointerDown={event => event.stopPropagation()}>
    <DesignLayer width={width} height={height}>
      <div style={{ position: 'absolute', left: 0, top: 0, width: 1920, height: 862,
        animation: 'classify-start-drop 0.45s cubic-bezier(0.25, 0.46, 0.45, 0.94) both' }}>
        <div style={{ position: 'absolute', left: 0, top: 0, width: 1920, height: 431,
          display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <img src={classifyAsset('classifyactivitystartcontrolbackground.png')} alt=''
            draggable={false} style={{ width: 786, height: 402, display: 'block' }} />
          <div style={{ position: 'absolute', inset: 0, padding: '48px 24px',
            boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <span style={{ fontSize: 64, lineHeight: 1.2, color: BROWN, textAlign: 'center' }}>
                {playerName}
              </span>
              {playerNumber > 1 && <span style={{ marginTop: 44, fontSize: 36, lineHeight: 1.2,
                color: BROWN, opacity: 0.6 }}>当前最高分：{highestScore}</span>}
            </div>
          </div>
        </div>
        <div style={{ position: 'absolute', left: 0, top: 431, width: 1920, height: 431,
          paddingTop: 76, boxSizing: 'border-box', display: 'flex', justifyContent: 'center',
          alignItems: 'flex-start' }}>
          <button type='button' aria-label='开始' title='开始' onClick={onStart}
            style={{ ...buttonStyle, animation: 'classify-play-in 1.45s ease-out both' }}>
            <img src={generalAsset('play.png')} alt='' draggable={false}
              style={{ width: 276, height: 286, display: 'block' }} />
          </button>
        </div>
      </div>
    </DesignLayer>
  </div>
}

/** 官方 `ActivityReadyGoTimeoutControl`：横条展开 + Ready / Go，总长 2.1s。 */
function FightingReadyGo({ elapsed, stageHeight }: { elapsed: number; stageHeight: number }) {
  const bar = elapsed < 180 ? elapsed / 180 * 1920 : elapsed < 1800 ? 1920
    : elapsed < 2100 ? (1 - (elapsed - 1800) / 300) * 1920 : 0
  const ready = elapsed >= 600 && elapsed < 1200
  const go = elapsed >= 1200 && elapsed < 2100
  const centerTop = (stageHeight - 196) / 2
  return <div data-classify-countdown='true' style={{ position: 'absolute', inset: 0, zIndex: 31,
    pointerEvents: 'none', overflow: 'hidden' }}>
    <img src={generalAsset('heidileft.png')} alt='' draggable={false}
      style={{ position: 'absolute', left: 0, top: centerTop, width: bar, height: 98, display: 'block' }} />
    <img src={generalAsset('heidiright.png')} alt='' draggable={false}
      style={{ position: 'absolute', right: 0, top: centerTop + 98, width: bar, height: 98, display: 'block' }} />
    {ready && <img src={generalAsset('ready.png')} alt='Ready' draggable={false}
      style={{ position: 'absolute', left: '50%', top: '50%', width: 522, height: 127,
        marginLeft: -261, marginTop: -64, animation: 'classify-pulse 0.2s ease-in-out infinite' }} />}
    {go && <img src={generalAsset('go.png')} alt='Go' draggable={false}
      style={{ position: 'absolute', left: '50%', top: '50%', width: 262, height: 157,
        marginLeft: -131, marginTop: -78, animation: 'classify-pulse 0.2s ease-in-out infinite' }} />}
  </div>
}

/** 官方 `ClassifyHudControl`：玩家名、计时/暂停、记分板。 */
function FightingHud({ playerName, elapsed, score, width, height, active, onPause }: {
  playerName: string; elapsed: number; score: number; width: number; height: number
  active: boolean; onPause: () => void
}) {
  return <div data-classify-hud='true' style={{ position: 'absolute', inset: 0, zIndex: 31,
    pointerEvents: 'none' }}>
    <DesignLayer width={width} height={height}>
      <div style={{ position: 'absolute', left: 20, top: 24, minWidth: 278, height: 80,
        boxSizing: 'border-box', padding: '0 20px', borderRadius: 26,
        background: 'rgba(0,0,0,0.2)', border: '3px solid rgba(255,255,255,0.2)',
        display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <span style={{ fontSize: 50, fontWeight: 700, lineHeight: 1, color: GAME_TEXT,
          whiteSpace: 'nowrap' }}>{playerName}</span>
      </div>
      <div style={{ position: 'absolute', left: '50%', top: 0, width: 308, height: 126,
        transform: 'translateX(-50%)' }}>
        <img src={classifyAsset('timerbackground.png')} alt='' draggable={false}
          style={{ position: 'absolute', inset: 0, width: 308, height: 126, display: 'block' }} />
        <div style={{ position: 'absolute', left: 0, top: 0, width: 308, height: 126,
          display: 'flex', alignItems: 'flex-start' }}>
          <span data-classify-time='true' style={{ width: 188, height: 66, marginTop: 10,
            lineHeight: '66px', textAlign: 'center', fontSize: 50, fontWeight: 700,
            color: GAME_TEXT, whiteSpace: 'nowrap' }}>{classifyClock(elapsed)}</span>
          <button type='button' aria-label='暂停' title='暂停' disabled={!active} onClick={onPause}
            style={{ ...buttonStyle, width: 64, height: 74, marginTop: 12,
              opacity: active ? 1 : 0.45 }}>
            <img src={generalAsset('pause.png')} alt='' draggable={false}
              style={{ width: 60, height: 62, display: 'block', margin: '0 auto' }} />
          </button>
        </div>
      </div>
      <div style={{ position: 'absolute', right: 20, top: 8, width: 294, height: 120 }}>
        <img src={generalAsset('scoreboardbackground.png')} alt='' draggable={false}
          style={{ position: 'absolute', inset: 0, width: 294, height: 120, display: 'block' }} />
        <span data-classify-score='true' style={{ position: 'absolute', right: 20, top: 20,
          width: 168, height: 66, lineHeight: '66px', textAlign: 'center', fontSize: 50,
          color: GAME_TEXT }}>{score}</span>
      </div>
    </DesignLayer>
  </div>
}

/** 官方 `ActivityComboControl`：右上 256×58 `multiplecombos` + 两张 56×78 数字。 */
function FightingCombo({ combo }: { combo: number }) {
  const digits = combo >= 10 ? [Math.floor(combo / 10), combo % 10] : [combo % 10]
  return <div data-classify-combo={combo} style={{ position: 'absolute', right: 20, top: 140,
    zIndex: 32, display: 'flex', alignItems: 'center', transformOrigin: 'center',
    animation: 'classify-combo-pop 0.9s linear both', pointerEvents: 'none' }}>
    <img src={generalAsset('multiplecombos.png')} alt='' draggable={false}
      style={{ width: 256, height: 58, display: 'block' }} />
    <div style={{ display: 'flex', alignItems: 'center', marginLeft: 6 }}>
      {digits.map((digit, index) => <img key={`${index}-${digit}`} alt='' draggable={false}
        src={generalAsset(`combos${digit}.png`)}
        style={{ width: 56, height: 78, display: 'block' }} />)}
    </div>
  </div>
}

/** 官方 `ActivityPauseControl`：788×488 暂停面板。 */
function FightingPause({ active, onResume, onReset }: {
  active: boolean; onResume: () => void; onReset: () => void
}) {
  return <div style={{ ...overlay, background: '#00000080', zIndex: 40 }} data-classify-pause='true'
    onClick={event => event.stopPropagation()} onPointerDown={event => event.stopPropagation()}>
    <div style={{ position: 'absolute', left: '50%', top: '50%', width: 788, height: 488,
      transform: 'translate(-50%, -50%)', animation: 'classify-pause-in 0.45s ease-out' }}>
      <img src={generalAsset('pausebackground.png')} alt='' draggable={false}
        style={{ position: 'absolute', inset: 0, width: 788, height: 488 }} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: 24, height: 85, lineHeight: '85px',
        textAlign: 'center', fontSize: 64, fontWeight: 700, color: GAME_TEXT }}>活动暂停</div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 209, display: 'flex',
        alignItems: 'flex-start', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center' }}>
          <button type='button' aria-label='继续' title='继续' disabled={!active} onClick={onResume}
            style={{ ...buttonStyle, width: 130, height: 135, opacity: active ? 1 : 0.5 }}>
            <img src={generalAsset('play.png')} alt='' draggable={false}
              style={{ width: 130, height: 135, display: 'block' }} />
          </button>
          <div style={{ marginTop: 12, fontSize: 32, fontWeight: 700, color: GAME_TEXT }}>继续</div>
        </div>
        <div style={{ textAlign: 'center', marginLeft: 154 }}>
          <button type='button' aria-label='重新开始' title='重置' disabled={!active} onClick={onReset}
            style={{ ...buttonStyle, width: 130, height: 135, opacity: active ? 1 : 0.5 }}>
            <img src={generalAsset('reset.png')} alt='' draggable={false}
              style={{ width: 130, height: 135, display: 'block' }} />
          </button>
          <div style={{ marginTop: 12, fontSize: 36, fontWeight: 700, color: GAME_TEXT }}>重置</div>
        </div>
      </div>
    </div>
  </div>
}

const rankBackgrounds: Record<number, { file: string; height: number }> = {
  1: { file: 'classifyrankitembackground1.png', height: 655 },
  2: { file: 'classifyrankitembackground2.png', height: 646 },
  3: { file: 'classifyrankitembackground3.png', height: 626 }
}
const normalRankBackground = { file: 'classifyrankitembackgroundnormal.png', height: 544 }
function rankColor(rank: number) {
  if (rank === 1) return '#AD602D'
  if (rank === 2) return '#4370A8'
  if (rank === 3) return '#A15E39'
  return BROWN
}

function RankCard({ entry, newest }: {
  entry: { playerName: string; score: number; timeMs: number; rank: number; createdAt: number }
  newest: boolean
}) {
  const background = entry.rank <= 3 ? rankBackgrounds[entry.rank] : normalRankBackground
  const color = rankColor(entry.rank)
  return <div data-classify-rank={entry.rank} data-player={entry.playerName}
    style={{ position: 'relative', flex: '0 0 auto', width: 404, height: 655, margin: '0 12px',
      transformOrigin: 'center bottom',
      animation: newest ? 'classify-rank-new 0.25s ease-out both' : undefined }}>
    <img src={classifyAsset(background.file)} alt='' draggable={false}
      style={{ position: 'absolute', left: 0, bottom: 0, width: 404, height: background.height,
        display: 'block', pointerEvents: 'none' }} />
    {entry.rank > 3 && <span style={{ position: 'absolute', left: 0, right: 0, bottom: 453,
      height: 64, lineHeight: '64px', textAlign: 'center', fontSize: 48, fontWeight: 700,
      color: '#FFFFFF' }}>{entry.rank}</span>}
    <span style={{ position: 'absolute', left: 0, right: 0, bottom: 335, height: 64,
      lineHeight: '64px', textAlign: 'center', fontSize: 48, fontWeight: 700, color,
      whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', padding: '0 12px',
      boxSizing: 'border-box' }}>{entry.playerName}</span>
    <span style={{ position: 'absolute', left: 130, width: 200, bottom: 227, height: 84,
      lineHeight: '84px', textAlign: 'center', fontSize: 64, fontWeight: 700, color }}>{entry.score}</span>
    <div style={{ position: 'absolute', left: 0, right: 0, bottom: 108, height: 47,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontSize: 32, fontWeight: 700, color, whiteSpace: 'nowrap' }}>
      <span>用时：</span><span>{classifyClock(entry.timeMs)}</span>
    </div>
  </div>
}

/** 官方 `Style.ClassifyActivityRankItemsControl`：1712 宽横向排行，左右 50×104 翻页。 */
function RankRow({ ranks }: {
  ranks: { playerName: string; score: number; timeMs: number; rank: number; createdAt: number }[]
}) {
  const scroll = useRef<HTMLDivElement>(null)
  const [offset, setOffset] = useState(0)
  const contentWidth = ranks.length * 428
  const newest = ranks.reduce((latest, entry) => entry.createdAt > latest.createdAt ? entry : latest, ranks[0])
  const page = (direction: -1 | 1) => {
    const node = scroll.current
    if (!node) return
    node.scrollLeft += direction * 1712
    setOffset(node.scrollLeft)
  }
  return <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
    {offset > 0 ? <button type='button' aria-label='上一页' title='上一页' onClick={() => page(-1)}
      style={{ ...buttonStyle, width: 50, height: 104, marginBottom: 214 }}>
      <img src={classifyAsset('leftarrow_normal.png')} alt='' draggable={false}
        style={{ width: 50, height: 104, display: 'block' }} />
    </button> : <span style={{ width: 50 }} />}
    <div ref={scroll} onScroll={event => setOffset(event.currentTarget.scrollLeft)}
      style={{ width: 1712, maxWidth: 1712, overflowX: 'auto', overflowY: 'hidden',
        display: 'flex', alignItems: 'flex-end', scrollbarWidth: 'none',
        justifyContent: contentWidth < 1712 ? 'center' : 'flex-start' }}>
      {ranks.map(entry => <RankCard key={`${entry.createdAt}-${entry.playerName}`}
        entry={entry} newest={entry.createdAt === newest.createdAt} />)}
    </div>
    {offset + 1712 < contentWidth ? <button type='button' aria-label='下一页' title='下一页'
      onClick={() => page(1)} style={{ ...buttonStyle, width: 50, height: 104, marginBottom: 214 }}>
      <img src={classifyAsset('rightarrow_normal.png')} alt='' draggable={false}
        style={{ width: 50, height: 104, display: 'block' }} />
    </button> : <span style={{ width: 50 }} />}
  </div>
}

/** 官方 Fighting 结算页：排行卡片 + 挑战/答案按钮（1.25s 后淡入）。 */
function FightingFinished({ ranks, width, height, onReset, onAnswers }: {
  ranks: Parameters<typeof RankRow>[0]['ranks']; width: number; height: number
  onReset: () => void; onAnswers: () => void
}) {
  return <div style={overlay} data-activity-completed='ClassifyFighting'
    onClick={event => event.stopPropagation()} onPointerDown={event => event.stopPropagation()}>
    <DesignLayer width={width} height={height}>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        <RankRow ranks={ranks} />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center',
          gap: 46, marginTop: 54, animation: 'classify-rank-buttons 0.4s ease-out 1.25s both' }}>
          <button type='button' aria-label='再玩一次' title='再玩一次' onClick={onReset}
            style={{ ...buttonStyle, width: 276, height: 114 }}>
            <img src={classifyAsset('buttonchallengenormal.png')} alt='' draggable={false}
              style={{ width: 276, height: 114, display: 'block' }} />
          </button>
          <button type='button' aria-label='查看答案' title='查看答案' onClick={onAnswers}
            style={{ ...buttonStyle, width: 276, height: 114 }}>
            <img src={classifyAsset('buttonanswernormal.png')} alt='' draggable={false}
              style={{ width: 276, height: 114, display: 'block' }} />
          </button>
        </div>
      </div>
    </DesignLayer>
  </div>
}

function FightingAnswers({ definition, elements, resourceMap, width, height, onBack }: {
  definition: ActivityDefinition; elements: SlideElement[]; resourceMap: Record<string, string>
  width: number; height: number; onBack: () => void
}) {
  const back = <button type='button' aria-label='返回' title='返回' onClick={onBack}
    style={{ ...buttonStyle, width: 250, height: 258 }}>
    <img src={generalAsset('buttonback_normal.png')} alt='' draggable={false}
      style={{ width: 250, height: 258, display: 'block' }} />
  </button>
  return <ClassifyAnswerPanels definition={definition} elements={elements} resourceMap={resourceMap}
    width={width} height={height} completed='ClassifyFightingAnswers' footer={back} />
}

/**
 * `Classify` 的 Fighting 模式：官方 `ClassifyGameController` 的开始页、Ready-Go、
 * HUD/计时/计分、连击条、暂停面板与结算排行。会话只保存在 WeakMap，不写回 XML。
 */
function ClassifyFighting({ definition, elements, resourceMap, width, height, playback }: {
  definition: ActivityDefinition; elements: SlideElement[]; resourceMap: Record<string, string>
  width: number; height: number; playback: ReturnType<typeof useActivityPlayback>
}) {
  const game = classifyGame(definition)
  const [, setTick] = useState(0)
  const [answers, setAnswers] = useState(false)
  const redraw = () => setTick(value => value + 1)
  const scale = width > 0 ? width / 1920 : 1
  const stageHeight = scale > 0 ? height / scale : 1080

  // 离页/选择模式卸载后暂停；再次挂载时显示官方暂停面板等待继续。
  useEffect(() => () => { pauseClassifyGame(definition) }, [definition])

  // Ready-Go 故事板走完后才显示素材和 HUD。
  useEffect(() => {
    if (game.stage !== 'readygo') return
    const started = game.readyGoStartedAt ?? performance.now()
    const remaining = Math.max(0, CLASSIFY_READY_GO_MS - (performance.now() - started))
    const timer = window.setTimeout(() => {
      beginClassifyPlaying(definition)
      playback.refresh()
      redraw()
    }, remaining)
    return () => window.clearTimeout(timer)
  }, [game.stage, definition])

  // Ready-Go 的横条/脉冲动画需要连续刷新；进入 playing 后改为 250ms 刷计时。
  useEffect(() => {
    if (game.stage !== 'readygo' && game.stage !== 'playing') return
    const timer = window.setInterval(redraw, game.stage === 'readygo' ? 30 : 250)
    return () => window.clearInterval(timer)
  }, [game.stage, definition])

  // 官方 ShowCombo 故事板：0.2s 展开 + 0.5s 保持 + 0.2s 收起。
  useEffect(() => {
    const event = game.comboEvent
    if (!event) return
    const timer = window.setTimeout(() => {
      dismissClassifyCombo(definition, event.id)
      redraw()
    }, 900)
    return () => window.clearTimeout(timer)
  }, [game.comboEvent?.id, definition])

  useEffect(() => {
    const pause = () => {
      if (game.stage !== 'playing') return
      pauseClassifyGame(definition)
      playback.refresh()
      redraw()
    }
    window.addEventListener('blur', pause)
    document.addEventListener('visibilitychange', pause)
    return () => {
      window.removeEventListener('blur', pause)
      document.removeEventListener('visibilitychange', pause)
    }
  }, [game.stage, definition])

  const start = () => {
    setAnswers(false)
    startClassifyReadyGo(definition)
    playActivityAudio(definition, 'Button')
    playActivityAudio(definition, 'ReadyGo')
    playback.refresh()
    redraw()
  }
  const reset = () => {
    setAnswers(false)
    playback.reset(definition)
    redraw()
  }
  const resume = () => {
    resumeClassifyGame(definition)
    playback.refresh()
    redraw()
  }
  const pause = () => {
    pauseClassifyGame(definition)
    playback.refresh()
    redraw()
  }

  return <section style={{ position: 'absolute', inset: 0, zIndex: 30, overflow: 'hidden',
    pointerEvents: 'none', fontFamily: FONT, userSelect: 'none', color: BROWN }}
  data-activity-canvas='Classify' data-activity-control='true' data-prevent-swipe='true'
  onClick={event => event.stopPropagation()}>
    <style>{`
      @keyframes classify-start-drop {
        0% { transform: translateY(-1080px); }
        33.33% { transform: translateY(0); }
        66.66% { transform: translateY(-20px); }
        100% { transform: translateY(0); }
      }
      @keyframes classify-play-in {
        0% { opacity: 0; transform: scale(0.9); }
        31% { opacity: 0; transform: scale(0.9); }
        41% { opacity: 1; transform: scale(1); }
        51% { opacity: 1; transform: scale(0.9); }
        62% { opacity: 1; transform: scale(1); }
        100% { opacity: 1; transform: scale(1); }
      }
      @keyframes classify-pulse {
        0% { transform: scale(1); }
        50% { transform: scale(1.06); }
        100% { transform: scale(1); }
      }
      @keyframes classify-combo-pop {
        0% { transform: scale(0); opacity: 0; }
        22.22% { transform: scale(1); opacity: 1; }
        77.78% { transform: scale(1); opacity: 1; }
        100% { transform: scale(0); opacity: 0; }
      }
      @keyframes classify-pause-in {
        from { margin-top: -1080px; }
        to { margin-top: 0; }
      }
      @keyframes classify-rank-new {
        from { transform: scale(0); }
        to { transform: scale(1); }
      }
      @keyframes classify-rank-buttons {
        from { opacity: 0; }
        to { opacity: 1; }
      }
      @keyframes classify-finished-in {
        from { opacity: 0; transform: translateY(-130px); }
        to { opacity: 1; transform: translateY(0); }
      }
    `}</style>
    {(game.stage === 'playing' || game.stage === 'paused') && <FightingHud
      playerName={classifyPlayerName(game)} elapsed={classifyElapsed(game)} score={game.score}
      width={width} height={height} active={game.stage === 'playing'} onPause={pause} />}
    {game.stage === 'ready' && <FightingStart playerName={classifyPlayerName(game)}
      playerNumber={game.playerNumber} highestScore={classifyHighestScore(game)}
      width={width} height={height} onStart={start} />}
    {game.stage === 'readygo' && <FightingReadyGo
      elapsed={Math.max(0, performance.now() - (game.readyGoStartedAt ?? performance.now()))}
      stageHeight={stageHeight} />}
    {game.stage === 'playing' && game.comboEvent && <div style={{ position: 'absolute',
      inset: 0, zIndex: 32, pointerEvents: 'none' }}>
      <DesignLayer width={width} height={height}>
        <FightingCombo key={game.comboEvent.id} combo={game.comboEvent.combo} />
      </DesignLayer>
    </div>}
    {game.stage === 'paused' && <FightingPause active onResume={resume} onReset={reset} />}
    {game.stage === 'finished' && !answers && <FightingFinished ranks={game.ranks}
      width={width} height={height} onReset={reset} onAnswers={() => setAnswers(true)} />}
    {game.stage === 'finished' && answers && <FightingAnswers definition={definition}
      elements={elements} resourceMap={resourceMap} width={width} height={height}
      onBack={() => setAnswers(false)} />}
    <span role='status' style={srOnly}>
      {game.stage === 'finished' ? `分类完成！${game.ranks[game.ranks.length - 1]?.playerName || ''}`
        : game.stage === 'paused' ? '活动已暂停' : ''}
    </span>
  </section>
}

/**
 * `Classify`/`SuperClassify` 的 Classical 模式没有开始页、计时器或计分板
 * （这些只由 `ClassifyGameController` 在 Fighting 模式创建）；完成全部素材后显示官方
 * `ActivityCompletedView` 的答案回顾面板，并在画布右侧提供官方 mini reset。
 */
export function ClassifyActivity({ definition, elements, resourceMap, width, height, playback }: {
  definition: ActivityDefinition; elements: SlideElement[]; resourceMap: Record<string, string>
  width: number; height: number; playback: ReturnType<typeof useActivityPlayback>
}) {
  if (definition.key === 'Classify' && definition.mode === 'Fighting') {
    return <ClassifyFighting definition={definition} elements={elements} resourceMap={resourceMap}
      width={width} height={height} playback={playback} />
  }
  const progress = playback.progress(definition)
  if (!progress.total || progress.accepted < progress.total) return null
  const finished = definition.key === 'SuperClassify'
    ? <SuperClassifyFinished definition={definition} elements={elements} resourceMap={resourceMap}
      width={width} height={height} onReset={() => playback.reset(definition)} />
    : <ClassifyFinished definition={definition} elements={elements} resourceMap={resourceMap}
      width={width} height={height} onReset={() => playback.reset(definition)} />
  return <>
    <style>{`
      @keyframes classify-finished-in {
        from { opacity: 0; transform: translateY(-130px); }
        to { opacity: 1; transform: translateY(0); }
      }
    `}</style>
    {finished}
    <span role='status' style={srOnly}>分类完成！</span>
  </>
}

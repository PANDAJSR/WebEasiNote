import type { CSSProperties } from 'react'
import type { ActivityDefinition, ActivityElement, SlideElement } from '../../types'
import type { useActivityPlayback } from '../../viewer/activities/useActivityPlayback'
import { ActivityElementRenderer } from './ActivityElementRenderer'

const BASE = (import.meta.env?.BASE_URL || '/').replace(/\/?$/, '/')
const classifyAsset = (name: string) => `${BASE}activity-ui/classify/${name}`
const generalAsset = (name: string) => `${BASE}activity-ui/general/${name}`

const BROWN = '#8C5233'
const FONT = '"Microsoft YaHei", "Microsoft YaHei UI", sans-serif'

const srOnly: CSSProperties = { position: 'absolute', width: 1, height: 1, overflow: 'hidden',
  clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }

const overlay: CSSProperties = { position: 'absolute', inset: 0, zIndex: 30, overflow: 'hidden',
  background: '#00000066', pointerEvents: 'auto', fontFamily: FONT, userSelect: 'none' }

/** 官方 `AutoScaleDecorator DesiredSlideSize="1920,1080"`：按幻灯片宽度缩放设计坐标。 */
function DesignLayer({ width, height, children }: {
  width: number; height: number; children: React.ReactNode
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

/** 官方 `ClassifyActivityFinishedControl` 的 Classical 模式：左右两张 696×780 容器背景。 */
function ClassifyFinished({ definition, elements, resourceMap, width, height, onReset }: {
  definition: ActivityDefinition; elements: SlideElement[]; resourceMap: Record<string, string>
  width: number; height: number; onReset: () => void
}) {
  const materials = materialIndex(elements, definition)
  // 官方 `ClassifyActivityFinishedControl` 固定只渲染前两个分类（Left/RightTitle = Classifies[0]/[1]）。
  const categories = definition.categories.slice(0, 2)
  return <div style={overlay} data-activity-completed='Classify'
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
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <ResetButton onReset={onReset} />
        </div>
      </div>
    </div>
    </DesignLayer>
  </div>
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

/**
 * `Classify`/`SuperClassify` 的 Classical 模式没有开始页、计时器或计分板
 * （这些只由 `ClassifyGameController` 在 Fighting 模式创建）；完成全部素材后显示官方
 * `ActivityCompletedView` 的答案回顾面板，并在画布右侧提供官方 mini reset。
 */
export function ClassifyActivity({ definition, elements, resourceMap, width, height, playback }: {
  definition: ActivityDefinition; elements: SlideElement[]; resourceMap: Record<string, string>
  width: number; height: number; playback: ReturnType<typeof useActivityPlayback>
}) {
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

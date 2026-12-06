import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import type { SlideData, TextLine } from '../enbx/parser'
import { ElementRenderer } from './slide-renderer/ElementRenderer'
import { EditableTextOverlay } from './slide-renderer/EditableTextOverlay'
import type { TextSelectionRange, TextStyleCommand, TextStyleState } from './text-style-commands'
import { applyTextStyleCommand, resolveTextStyleState } from './text-style-editing'
import { useElementEditInteractions } from './slide-renderer/useElementEditInteractions'
import { getStaticPlan, isStaticRun } from '../rendering/staticPlan'
import { StaticRunLayer } from './slide-renderer/StaticRunLayer'
import { EditSelectionBox } from './slide-renderer/EditSelectionBox'
import { PlaybackSelectionOverlay } from './selection/PlaybackSelectionOverlay'
import type { PlaybackSelection } from '../viewer/usePlaybackSelection'
import { useActivityPlayback } from '../viewer/activities/useActivityPlayback'
import { ActivityControls } from './activities/ActivityControls'
import { ActivityOverlays } from './activities/ActivityOverlays'
import { QuestionActivityChrome } from './activities/QuestionChrome'
import { AnnotationSurface } from './annotation/AnnotationSurface'
import { elementHyperlinkLabel, parseElementHyperlink } from '../viewer/element-hyperlink'
interface SlideRendererProps {
  slide: SlideData
  scale?: number
  resourceMap?: Record<string, string>
  slideIndex?: number
  currentIndex?: number
  elementDisplayStyles?: Record<string, CSSProperties>
  elementRenderStates?: Record<string, boolean>
  onElementClick?: (elementId: string) => boolean
  /** 播放态执行元素 `Hyperlink`；编辑态不挂载跳转热区。 */
  onElementHyperlink?: (uri: string) => void
  onEditElementDrag?: (elementId: string, nextX: number, nextY: number) => void
  onEditElementResize?: (elementId: string, nextX: number, nextY: number, nextWidth: number, nextHeight: number) => void
  onEditTextUpdate?: (elementId: string, nextTextLines: TextLine[]) => void
  onEditAudioUpdate?: (elementId: string, edit: import('../viewer/audio-editing').AudioEdit) => void
  onEditTextStyleStateChange?: (state: TextStyleState | null) => void
  isEditMode?: boolean
  selectedElementId?: string | null
  textStyleCommand?: TextStyleCommand | null
  playbackSelection?: PlaybackSelection
}
// 这些元素没有内置交互控件，可以在整个元素矩形上挂 `Hyperlink` 热区；
// 音频/视频/Flash/学科卡片等保留自身按钮，避免透明按钮遮挡播放控件。
const hyperlinkHotspotTypes = new Set([
  'text', 'shape', 'picture', 'table', 'chart', 'topic', 'mathFormula', 'geometry',
  'cylinder', 'cone', 'cube', 'ink', 'unknown'
])

/**
 * 幻灯片渲染器 - 使用 DOM 实现矢量渲染
 */
export function SlideRenderer({
  slide,
  scale = 1,
  resourceMap = {},
  slideIndex = 0,
  currentIndex = 0,
  elementDisplayStyles = {},
  elementRenderStates = {},
  onElementClick,
  onElementHyperlink,
  onEditElementDrag,
  onEditElementResize,
  onEditTextUpdate,
  onEditAudioUpdate,
  onEditTextStyleStateChange,
  isEditMode = false,
  selectedElementId = null,
  textStyleCommand = null,
  playbackSelection
}: SlideRendererProps) {
  const [editingTextElementId, setEditingTextElementId] = useState<string | null>(null)
  const [draftTextLinesMap, setDraftTextLinesMap] = useState<Record<string, TextLine[]>>({})
  const [editingInjectedTextLinesMap, setEditingInjectedTextLinesMap] = useState<Record<string, TextLine[]>>({})
  const textSelectionRangeMapRef = useRef<Record<string, TextSelectionRange | null>>({})
  const appliedTextStyleCommandIdRef = useRef<number | null>(null)
  const backgroundImageUrl = slide.backgroundImage ? resourceMap[slide.backgroundImage] : null
  const scaledWidth = slide.width * scale
  const scaledHeight = slide.height * scale
  const [selectionPreview, setSelectionPreview] = useState<SlideData['elements'] | null>(null)
  const [inkPreview, setInkPreview] = useState<SlideData['elements'] | null>(null)
  const [viewFronts, setViewFronts] = useState<{ slide: SlideData; ids: string[] }>({ slide, ids: [] })
  const frontIds = viewFronts.slide === slide ? viewFronts.ids : []
  const annotation = playbackSelection?.annotation
  const interacting = !!playbackSelection?.enabled || !!annotation && (annotation.state.frozen || annotation.state.tool !== 'play')
  const activity = useActivityPlayback(slide, scale, !isEditMode && !interacting
    && slideIndex === currentIndex, elementDisplayStyles, elementRenderStates)
  const renderItems = useMemo(() => inkPreview || (isEditMode || interacting ? slide.elements : getStaticPlan(slide)),
    [slide, isEditMode, interacting, inkPreview])
  const {
    resolveElementBounds,
    handleEditElementMouseDown,
    handleResizeHandleMouseDown,
    handleEditElementClick,
    handleSlideClickCapture,
    selectedResizeHandles
  } = useElementEditInteractions({
    slide,
    scale,
    isEditMode,
    editingTextElementId,
    elementDisplayStyles,
    elementRenderStates,
    onElementClick,
    onEditElementDrag,
    onEditElementResize
  })
  useEffect(() => {
    if (!isEditMode) {
      setEditingTextElementId(null)
      setDraftTextLinesMap({})
      setEditingInjectedTextLinesMap({})
      textSelectionRangeMapRef.current = {}
      onEditTextStyleStateChange?.(null)
    }
  }, [isEditMode, onEditTextStyleStateChange, slide.id])
  useEffect(() => {
    if (!selectedElementId) {
      setEditingTextElementId(null)
      setDraftTextLinesMap({})
      setEditingInjectedTextLinesMap({})
      textSelectionRangeMapRef.current = {}
      onEditTextStyleStateChange?.(null)
      return
    }
    if (editingTextElementId && selectedElementId !== editingTextElementId) {
      setEditingTextElementId(null)
      setDraftTextLinesMap({})
      setEditingInjectedTextLinesMap({})
      textSelectionRangeMapRef.current = {}
    }
  }, [editingTextElementId, onEditTextStyleStateChange, selectedElementId])
  useEffect(() => {
    if (!selectedElementId) return
    const targetElement = slide.elements.find(element => element.id === selectedElementId)
    if (!targetElement || targetElement.type !== 'text') {
      onEditTextStyleStateChange?.(null)
      return
    }
    const currentRange = textSelectionRangeMapRef.current[selectedElementId] || null
    const sourceLines = draftTextLinesMap[selectedElementId]
      || editingInjectedTextLinesMap[selectedElementId]
      || targetElement.textLines
    onEditTextStyleStateChange?.(resolveTextStyleState(sourceLines, currentRange))
  }, [
    draftTextLinesMap,
    editingInjectedTextLinesMap,
    onEditTextStyleStateChange,
    selectedElementId,
    slide.elements
  ])
  useEffect(() => {
    if (!textStyleCommand || !selectedElementId) return
    if (appliedTextStyleCommandIdRef.current === textStyleCommand.id) return
    appliedTextStyleCommandIdRef.current = textStyleCommand.id
    const targetElement = slide.elements.find(element => element.id === selectedElementId)
    if (!targetElement || targetElement.type !== 'text') return
    const sourceLines = draftTextLinesMap[selectedElementId]
      || editingInjectedTextLinesMap[selectedElementId]
      || targetElement.textLines
    if (sourceLines.length === 0) return
    const isEditingCurrentElement = isEditMode && editingTextElementId === selectedElementId
    const selectionRange = isEditingCurrentElement
      ? textSelectionRangeMapRef.current[selectedElementId]
      : null
    const nextTextLines = applyTextStyleCommand(sourceLines, textStyleCommand, selectionRange)
    setDraftTextLinesMap(prev => ({
      ...prev,
      [selectedElementId]: nextTextLines
    }))
    if (isEditingCurrentElement) {
      setEditingInjectedTextLinesMap(prev => ({
        ...prev,
        [selectedElementId]: nextTextLines
      }))
    }
    onEditTextUpdate?.(selectedElementId, nextTextLines)
    onEditTextStyleStateChange?.(resolveTextStyleState(nextTextLines, selectionRange))
  }, [
    draftTextLinesMap,
    editingInjectedTextLinesMap,
    editingTextElementId,
    isEditMode,
    onEditTextUpdate,
    onEditTextStyleStateChange,
    selectedElementId,
    slide.elements,
    textStyleCommand
  ])
  return (
    <div
      style={{
        position: 'relative',
        width: scaledWidth,
        height: scaledHeight,
        overflow: 'hidden',
        transformOrigin: 'top left',
        userSelect: 'none',
        WebkitUserSelect: 'none'
      }}
      onClickCapture={interacting && !isEditMode ? undefined : handleSlideClickCapture}
    >
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: slide.width,
          height: slide.height,
          backgroundColor: slide.backgroundColor,
          backgroundImage: backgroundImageUrl ? `url(${backgroundImageUrl})` : undefined,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          backgroundRepeat: 'no-repeat',
          transform: `scale(${scale})`,
          transformOrigin: 'top left'
        }}
      >
         {[...renderItems, ...(selectionPreview?.filter(element => !slide.elements.some(source => source.id === element.id)) || [])].flatMap(item => {
          if (isStaticRun(item)) {
            // 外部逐元素样式/可见性变化时回退，不能烘焙过期状态。
            const changed = item.elements.some(element => elementDisplayStyles[element.id]
              || elementRenderStates[element.id] !== undefined)
            if (!changed) return [<div key={item.id} style={{ position: 'absolute', inset: 0, isolation: 'isolate', pointerEvents: 'none' }}>
              <StaticRunLayer run={item} width={slide.width} height={slide.height} scale={scale} /></div>]
          }
           return (isStaticRun(item) ? item.elements : [item]).map(sourceElement => {
             const element = selectionPreview?.find(preview => preview.id === sourceElement.id) || sourceElement
              const canvasActivity = !isEditMode && !interacting && slideIndex === currentIndex
               && element.type === 'activity' && slide.activities?.find(definition => definition.playable
                 && definition.id === element.activityId)
              if (canvasActivity && (canvasActivity.key === 'Judge' || canvasActivity.competition?.items.some(item => item.id === element.id)
               || canvasActivity.matching?.materials.some(item => item.id === element.id)
               || canvasActivity.matching?.stemId === element.id)) return null
            if (elementRenderStates[element.id] === false && element.type !== 'audio') return null
            const bounds = resolveElementBounds(element)
            const draftTextLines = draftTextLinesMap[element.id]
            const injectedEditingTextLines = editingInjectedTextLinesMap[element.id]
            const isEditingCurrentElement = isEditMode && editingTextElementId === element.id
            const renderedElement = (() => {
              if (!draftTextLines) return element
              if (element.type === 'text') {
                return { ...element, textLines: draftTextLines }
              }
              if (element.type === 'shape') {
                return { ...element, inlineText: draftTextLines }
              }
              return element
            })()
            const renderedElementWithEditingState = (() => {
              if (!isEditingCurrentElement) return renderedElement
              // 编辑形状文本时保留形状本体，仅隐藏形状原文本，避免出现“白底遮挡”观感
              if (renderedElement.type === 'shape') {
                return { ...renderedElement, inlineText: [] }
              }
              return renderedElement
            })()
            const hideReadOnlyTextLayer = isEditMode
              && element.type === 'text'
              && editingTextElementId === element.id
            const canEditText = element.type === 'text' || element.type === 'shape'
            const elementTextLines = element.type === 'text'
              ? element.textLines
              : (element.type === 'shape' ? (element.inlineText || []) : [])
            const overlayTextLines = injectedEditingTextLines || elementTextLines
            const elementArrangingType = element.type === 'text'
              ? element.arrangingType
              : 'Horizontal'
            return (
              <div
                key={element.id}
                data-slide-element='true'
                data-element-id={element.id}
                {...activity.handlers(element)}
                style={{
                  position: 'absolute',
                  left: bounds.x,
                  top: bounds.y,
                  width: bounds.width,
                  height: bounds.height,
                   overflow: 'visible',
                   isolation: 'isolate',
                    zIndex: frontIds.includes(element.id) ? frontIds.indexOf(element.id) + 1 : undefined,
                  cursor: isEditMode
                    ? canEditText && editingTextElementId === element.id
                      ? 'text'
                      : 'move'
                    : undefined,
                  ...elementDisplayStyles[element.id],
                  ...(!isEditMode ? activity.style(element) : {})
                }}
                onMouseDown={event => handleEditElementMouseDown(element, event)}
                onClick={() => { if (isEditMode || element.type !== 'activity') handleEditElementClick(element.id) }}
                onDoubleClick={event => {
                  if (!isEditMode || !canEditText) return
                  event.stopPropagation()
                  event.preventDefault()
                  onElementClick?.(element.id)
                  setEditingTextElementId(element.id)
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    left: -bounds.x,
                    top: -bounds.y,
                    visibility: hideReadOnlyTextLayer ? 'hidden' : undefined
                  }}
                >
                  <ElementRenderer
                    element={renderedElementWithEditingState}
                    scale={1}
                    resourceMap={resourceMap}
                    slideIndex={slideIndex}
                    currentIndex={currentIndex}
                    isEditMode={isEditMode}
                    onEditAudioUpdate={onEditAudioUpdate}
                    isVisible={elementRenderStates[element.id] !== false}
                    slideWidth={slide.width}
                    slideHeight={slide.height}
                    viewControlsEnabled={!interacting}
                    onViewFront={id => setViewFronts(previous => ({ slide,
                      ids: [...(previous.slide === slide ? previous.ids.filter(item => item !== id) : []), id] }))}
                  />
                </div>
                {!isEditMode && !interacting && onElementHyperlink && element.hyperlink
                  && (hyperlinkHotspotTypes.has(element.type) || element.type === 'view')
                  && elementDisplayStyles[element.id]?.visibility !== 'hidden'
                  && elementDisplayStyles[element.id]?.display !== 'none'
                  && Number(elementDisplayStyles[element.id]?.opacity ?? 1) > 0
                  && parseElementHyperlink(element.hyperlink) && (
                  <button type='button' data-element-hyperlink={element.id}
                    data-subject-control='true' data-prevent-swipe='true'
                    aria-label={elementHyperlinkLabel(parseElementHyperlink(element.hyperlink)!)}
                    style={{ position: 'absolute', inset: 0, zIndex: 20, border: 0, margin: 0,
                      padding: 0, background: 'transparent', cursor: 'pointer' }}
                    onPointerDown={event => event.stopPropagation()}
                    onMouseDown={event => event.stopPropagation()}
                    onClick={event => {
                      event.stopPropagation()
                      onElementHyperlink(element.hyperlink!)
                    }} />
                )}
                {isEditMode && canEditText && editingTextElementId === element.id && (
                  <EditableTextOverlay
                    textLines={overlayTextLines}
                    rotation={element.rotation || 0}
                    arrangingType={elementArrangingType}
                    externalSelectionRange={textSelectionRangeMapRef.current[element.id] || null}
                    onSelectionChange={range => {
                      textSelectionRangeMapRef.current[element.id] = range
                      if (element.type === 'text') {
                        const nextSourceLines = draftTextLinesMap[element.id]
                          || editingInjectedTextLinesMap[element.id]
                          || element.textLines
                        onEditTextStyleStateChange?.(resolveTextStyleState(nextSourceLines, range))
                      }
                    }}
                    onCancel={() => {
                      setDraftTextLinesMap(prev => {
                        if (!prev[element.id]) return prev
                        const next = { ...prev }
                        delete next[element.id]
                        return next
                      })
                      setEditingInjectedTextLinesMap(prev => {
                        if (!prev[element.id]) return prev
                        const next = { ...prev }
                        delete next[element.id]
                        return next
                      })
                      delete textSelectionRangeMapRef.current[element.id]
                      onEditTextStyleStateChange?.(null)
                      setEditingTextElementId(null)
                    }}
                    onLiveChange={nextTextLines => {
                      setDraftTextLinesMap(prev => ({
                        ...prev,
                        [element.id]: nextTextLines
                      }))
                      if (element.type === 'text') {
                        onEditTextStyleStateChange?.(
                          resolveTextStyleState(
                            nextTextLines,
                            textSelectionRangeMapRef.current[element.id] || null
                          )
                        )
                      }
                    }}
                    onCommit={nextTextLines => {
                      setDraftTextLinesMap(prev => {
                        if (!prev[element.id]) return prev
                        const next = { ...prev }
                        delete next[element.id]
                        return next
                      })
                      setEditingInjectedTextLinesMap(prev => {
                        if (!prev[element.id]) return prev
                        const next = { ...prev }
                        delete next[element.id]
                        return next
                      })
                      delete textSelectionRangeMapRef.current[element.id]
                      onEditTextUpdate?.(element.id, nextTextLines)
                      onEditTextStyleStateChange?.(null)
                      setEditingTextElementId(null)
                    }}
                  />
                )}
              </div>
            )
          })
        })}
        {isEditMode && selectedElementId && (() => {
          const selectedElement = slide.elements.find(element => element.id === selectedElementId)
          if (!selectedElement) return null
          return (
            <EditSelectionBox element={selectedElement} handles={selectedResizeHandles} onResize={handleResizeHandleMouseDown} />
          )
        })()}
        {isEditMode && slide.activities?.map(definition => {
          const chrome = definition.choice || definition.judge
          return chrome ? <QuestionActivityChrome key={definition.id} title={chrome.title} interval={chrome.interval} /> : null
        })}
        {!isEditMode && !interacting && slideIndex === currentIndex && <ActivityOverlays slide={slide}
          resourceMap={resourceMap} scale={scale} playback={activity} />}
      </div>
      {!isEditMode && playbackSelection?.enabled && <PlaybackSelectionOverlay key={`${slide.id}:${annotation?.epoch ?? 0}`}
        slide={slide} scale={scale} selection={playbackSelection} elementDisplayStyles={elementDisplayStyles}
        resourceMap={resourceMap}
        elementRenderStates={elementRenderStates} onPreview={setSelectionPreview} />}
      {!isEditMode && annotation && (annotation.state.frozen || ['pen', 'eraser', 'stroke-eraser'].includes(annotation.state.tool))
        && <AnnotationSurface key={`${slide.id}:${annotation.epoch}`} slide={slide} scale={scale}
          annotation={annotation} onPreview={setInkPreview} />}
      {!isEditMode && slideIndex === currentIndex && <ActivityControls playback={activity}
        paused={interacting} scale={scale} width={slide.width} />}
    </div>
  )
}

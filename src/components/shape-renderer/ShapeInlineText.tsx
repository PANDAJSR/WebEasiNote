import type { ShapeElement } from '../../enbx/shapes'
import { useLayoutEffect, useRef, useState } from 'react'
import { buildFontFamily, getSyntheticBoldLetterSpacingPx } from '../../text/font-utils'
import { renderEmojiText } from '../../text/emoji-text'
import { resolveTextMarkers } from '../../text/text-markers'
import { sliceLineRunsByLineProperties } from '../slide-renderer/text-layout-utils'
import {
  convertSeewoLineSpacingToFontMultiplier,
  resolveWpfRenderingFontLineSpacing
} from '../../text/line-spacing'

function buildTextGradient(run: NonNullable<ShapeElement['inlineText']>[number]['textRuns'][number]): string | undefined {
  const gradient = run.gradient
  if (!gradient || gradient.stops.length === 0) return undefined

  const dx = gradient.endPoint.x - gradient.startPoint.x
  const dy = gradient.endPoint.y - gradient.startPoint.y
  const angle = Number.isFinite(dx) && Number.isFinite(dy) && (dx !== 0 || dy !== 0)
    ? (Math.atan2(dy, dx) * 180) / Math.PI + 90
    : 180
  const stops = gradient.stops
    .map(stop => `${stop.color} ${(stop.offset * 100).toFixed(2)}%`)
    .join(', ')

  return `linear-gradient(${angle.toFixed(2)}deg, ${stops})`
}

export function ShapeInlineText({ element, scale, visualPadding }: { element: ShapeElement; scale: number; visualPadding: number }) {
  const { inlineText, width, height, textLayout } = element
  const verticalAlignment = element.inlineTextVerticalAlignment || 'Top'
  // 官方 IsTextLocationCustomize=True 后直接用保存的 TextWidth/TextMargin/TextContainerMargin，
  // 不再套用按形状类型推导的默认 10px 内缩。
  const custom = !!textLayout
  const extraHorizontalPadding = custom ? 0 : 10 * scale
  const layoutLeft = custom ? (textLayout.containerMargin.left + textLayout.margin.left) * scale : 0
  const layoutTop = custom ? (textLayout.containerMargin.top + textLayout.margin.top) * scale : 0
  const layoutWidth = custom
    ? Math.max(0, textLayout.width - textLayout.margin.left - textLayout.margin.right) * scale
    : width * scale
  const layoutHeight = custom
    ? Math.max(0, height - textLayout.containerMargin.top - textLayout.containerMargin.bottom
      - textLayout.margin.top - textLayout.margin.bottom) * scale
    : height * scale
  // 官方 TextBlock 从顶部开始排版溢出内容，Chromium 的居中会上下均分。
  const containerRef = useRef<HTMLDivElement>(null)
  const [contentOverflows, setContentOverflows] = useState(false)
  useLayoutEffect(() => {
    const container = containerRef.current
    if (!container) return
    const available = container.clientHeight
    const total = Array.from(container.children).reduce((sum, child) => {
      const style = getComputedStyle(child)
      return sum + child.getBoundingClientRect().height
        + (parseFloat(style.marginTop) || 0) + (parseFloat(style.marginBottom) || 0)
    }, 0)
    setContentOverflows(total > available + 0.5)
  }, [element, scale])

    if (!inlineText || inlineText.length === 0) return null

    const markers = resolveTextMarkers(inlineText)

    const getLineHeightPx = (line: NonNullable<ShapeElement['inlineText']>[number]): number | null => {
      if (line.fixedLineSpacing && line.fixedLineSpacing > 0) {
        return line.fixedLineSpacing * scale
      }
      const maxRun = line.textRuns.reduce(
        (max, run) => (run.fontSize > max.fontSize ? run : max),
        line.textRuns[0]
      )
      if (!maxRun) return null
      const multiplier = convertSeewoLineSpacingToFontMultiplier(line.lineSpacing, maxRun)
      return multiplier ? maxRun.fontSize * scale * multiplier : null
    }
    const getLineHeight = (line: NonNullable<ShapeElement['inlineText']>[number]): string => {
      const lineHeightPx = getLineHeightPx(line)
      return lineHeightPx === null ? 'normal' : `${lineHeightPx}px`
    }
    const getStrutRun = (line: NonNullable<ShapeElement['inlineText']>[number]) =>
      line.textRuns.reduce((max, run) => (run.fontSize > max.fontSize ? run : max), line.textRuns[0])

    /**
     * 官方 `AdaptLineSpace` 在 `LineSpacing`（倍率）分支把字形框下移
     * `0.8 × RenderLineSpace`，Chromium 的 `line-height` 只均分剩余空间。
     * 形状内联文本整体居中后，浏览器会把字形画得比官方低 `0.3 × RenderLineSpace`，
     * 这里把整行上移相同距离（不改变行盒占位）。
     */
    const getLineOffsetPx = (line: NonNullable<ShapeElement['inlineText']>[number]): number | undefined => {
      if (line.fixedLineSpacing && line.fixedLineSpacing > 0) return undefined
      const lineHeightPx = getLineHeightPx(line)
      if (!lineHeightPx || !line.lineSpacing) return undefined
      let fontLineHeight = 0
      for (const run of line.textRuns) {
        if (!run.text || run.text.replace(/[\r\n]/g, '').length === 0) continue
        fontLineHeight = Math.max(
          fontLineHeight,
          run.fontSize * scale * resolveWpfRenderingFontLineSpacing(run.fontFamily)
        )
      }
      const renderLineSpace = lineHeightPx - fontLineHeight
      if (renderLineSpace <= 0) return undefined
      // 官方把字形框下移 0.8 × RenderLineSpace，Chromium 只均分剩余空间，
      // 因此浏览器比官方高 0.3 × RenderLineSpace，需要整体下移。
      return 0.3 * renderLineSpace
    }

    return (
      <div
        ref={containerRef}
        style={{
          position: 'absolute',
          top: visualPadding * scale + layoutTop,
          left: visualPadding * scale + layoutLeft,
          width: layoutWidth,
          height: layoutHeight,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: contentOverflows
            ? 'flex-start'
            : verticalAlignment === 'Bottom'
              ? 'flex-end'
              : verticalAlignment === 'Center' ? 'center' : 'flex-start',
          padding: 0,
          boxSizing: 'border-box',
        }}
      >
        {inlineText.map((line, lineIndex) => (
          (() => {
            const hasRenderableText = line.textRuns.some(run => run.text.replace(/[\r\n]/g, '').length > 0)
            const firstRun = line.textRuns[0]
            const lineHeightPx = getLineHeightPx(line)
            const hasExplicitBreak = line.textRuns.some(run => /[\r\n]/.test(run.text))
            const forceLineHeight = lineHeightPx !== null && !hasExplicitBreak
              && !(line.lines && line.lines.length > 1)

            const strutRun = getStrutRun(line)
            return (
              <div
                key={lineIndex}
                style={{
                  width: '100%',
                  position: 'relative',
                  // 形状内联文本的垂直居中由形状高度决定；LineSpacing 分支按官方
                  // 0.8/0.2 的字形框位移把整行上移，见 `getLineOffsetPx`。
                  top: getLineOffsetPx(line),
                  height: forceLineHeight ? lineHeightPx : undefined,
                  paddingLeft: (line.marginLeft || 0) * scale + extraHorizontalPadding,
                  paddingRight: extraHorizontalPadding,
                  textAlign: line.textAlignment.toLowerCase() as 'left' | 'center' | 'right',
                  fontFamily: buildFontFamily(strutRun?.fontFamily),
                  fontSize: strutRun ? strutRun.fontSize * scale : undefined,
                  fontStyle: strutRun?.fontStyle,
                  fontWeight: strutRun?.fontWeight,
                  fontSynthesis: 'style weight',
                  lineHeight: getLineHeight(line),
                  // 官方忽略首段段前距（与 TextElementRenderer 一致）。
                  marginTop: lineIndex === 0 ? 0 : (line.spaceBefore || 0) * scale,
                  marginBottom: (line.spaceAfter || 0) * scale,
                  direction: line.direction === 'RightToLeft' ? 'rtl' : 'ltr',
                  whiteSpace: 'pre-wrap',
                  overflowWrap: 'anywhere',
                  wordBreak: 'break-all',
                  lineBreak: 'anywhere',
                  textIndent: line.indentType === 'FirstLine' && (line.indent || 0) !== 0
                    ? `${(line.indent || 0) * scale}px`
                    : undefined
                }}
              >
                {(() => {
                  const marker = markers[lineIndex]
                  if (!marker) return null
                  const markerAreaWidth = Math.max((line.indent || 0) * scale, 12 * scale)
                  const textStart = (line.marginLeft || 0) * scale + extraHorizontalPadding
                  const markerLeft = Math.max(0, textStart - markerAreaWidth)
                  return (
                    <span
                      style={{
                        position: 'absolute',
                        left: markerLeft,
                        top: 0,
                        width: markerAreaWidth,
                        textAlign: 'right',
                        paddingRight: 2 * scale,
                        fontFamily: marker.fontFamily,
                        fontSize: (line.textRuns[0]?.fontSize || 16) * scale,
                        fontSynthesis: 'style weight',
                        color: firstRun?.color || '#000000',
                        opacity: firstRun?.opacity ?? 1,
                        lineHeight: 'inherit',
                        whiteSpace: 'pre'
                      }}
                    >
                      {marker.text}
                    </span>
                  )
                })()}
                {hasRenderableText
                  ? (() => {
                    // 官方换行结果（`LineProperty`）按视觉行渲染，避免浏览器把收尾标点
                    // 挤到下一行行首（WPF 有禁则处理，`line-break: anywhere` 没有）。
                    const visualLines = sliceLineRunsByLineProperties(line.textRuns, line.lines)
                    const renderRuns = (runs: typeof line.textRuns) => runs.map((run, runIndex) => {
                      const gradient = buildTextGradient(run)
                      const opacity = (run.opacity ?? 1) * (run.gradient?.opacity ?? 1)
                      return (
                        <span
                          key={runIndex}
                          style={{
                            fontFamily: buildFontFamily(run.fontFamily),
                            fontSize: run.fontSize * scale,
                            fontStyle: run.fontStyle,
                            fontWeight: run.fontWeight,
                            fontSynthesis: 'style weight',
                            letterSpacing: getSyntheticBoldLetterSpacingPx(run.fontFamily, run.fontWeight, run.fontSize * scale),
                            color: gradient ? 'transparent' : run.color,
                            backgroundImage: gradient,
                            backgroundClip: gradient ? 'text' : undefined,
                            WebkitBackgroundClip: gradient ? 'text' : undefined,
                            WebkitTextFillColor: gradient ? 'transparent' : undefined,
                            opacity,
                            textDecoration: run.decoration === 'Underline' ? 'underline' : 'none',
                            whiteSpace: 'inherit',
                            overflowWrap: 'anywhere',
                            wordBreak: 'break-all',
                            lineBreak: 'anywhere'
                          }}
                        >
                          {renderEmojiText(run.text)}
                        </span>
                      )
                    })
                    return visualLines.length > 1
                      ? visualLines.map((vLine, vLineIdx) => (
                        <span
                          key={vLineIdx}
                          style={{
                            display: 'block',
                            height: lineHeightPx ?? undefined,
                            whiteSpace: 'pre',
                            textIndent: vLineIdx === 0 ? 'inherit' : '0px'
                          }}
                        >
                          {renderRuns(vLine.runs)}
                        </span>
                      ))
                      : renderRuns(line.textRuns)
                  })()
                  : (
                    <span
                      style={{
                        fontFamily: buildFontFamily(firstRun?.fontFamily),
                        fontSize: (firstRun?.fontSize || 16) * scale,
                        fontStyle: firstRun?.fontStyle || 'normal',
                        fontWeight: firstRun?.fontWeight || 'normal',
                        fontSynthesis: 'style weight',
                        letterSpacing: getSyntheticBoldLetterSpacingPx(firstRun?.fontFamily, firstRun?.fontWeight, (firstRun?.fontSize || 16) * scale),
                        color: firstRun?.color || '#000000',
                        opacity: firstRun?.opacity ?? 1,
                        textDecoration: firstRun?.decoration === 'Underline' ? 'underline' : 'none',
                        whiteSpace: 'inherit',
                        overflowWrap: 'anywhere',
                        wordBreak: 'break-all',
                        lineBreak: 'anywhere'
                      }}
                    >
                      {'\u00A0'}
                    </span>
                  )}
              </div>
            )
          })()
        ))}
      </div>
    )
}

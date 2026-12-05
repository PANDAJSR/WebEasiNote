import type { CSSProperties } from 'react'
import type { TextElement } from '../../enbx/parser'
import { buildFontFamily } from '../../text/font-utils'
import {
  convertSeewoLineSpacingToFontMultiplier,
  resolveWpfRenderingFontLineSpacing
} from '../../text/line-spacing'
import {
  buildTextGradient,
  getShadowStyle,
  getTextStrokeStyle
} from './text-style-utils'
import { resolveTextMarkers } from '../../text/text-markers'
import { TextMarkerSpan } from './TextMarkerSpan'
import { measureRunWidth, sliceLineRunsByLineProperties } from './text-layout-utils'
import { RuledPaperRenderer } from './RuledPaperRenderer'

export function TextElementRenderer({ element, scale }: { element: TextElement; scale: number }) {
  const contentScale = element.playbackContentScale || 1
  // 同时放大字号、行距、段落间距、内边距、边框和效果，避免只改变文本框而重新排版。
  const layoutElement = contentScale === 1 ? element : { ...element,
    x: element.x / contentScale, y: element.y / contentScale,
    width: element.width / contentScale, height: element.height / contentScale }
  return element.ruledPaper
    ? <RuledPaperRenderer element={layoutElement} scale={scale * contentScale} />
    : <TextElementContent element={layoutElement} scale={scale * contentScale} />
}

function TextElementContent({ element, scale }: { element: TextElement; scale: number }) {
  const { x, y, width, height, textLines } = element
  const enableAutoWrap = !element.ruledPaper && element.arrangingType !== 'Vertical'
  const markers = resolveTextMarkers(textLines)
  const textOuterPadding = 10 * scale
  // Manual 文本框（Text 元素）官方顶部还带有 10px 内边距；Height 自适应文本框没有。
  const textVerticalPadding = 10 * scale
  const textTopPadding = textVerticalPadding
    + (element.sizeToContent === 'Manual' && element.verticalTextAlignment === 'Top' ? 10 * scale : 0)
  const mainHeight = height * scale
  const baseWidth = (width + 2) * scale
  const containerPadding = textVerticalPadding
  const getMaxFontRun = (line: TextElement['textLines'][number]) =>
    line.textRuns.reduce(
      (max, run) => (run.fontSize > max.fontSize ? run : max),
      line.textRuns[0]
    )
  const getLineHeightPx = (line: TextElement['textLines'][number]): number | null => {
    if (line.fixedLineSpacing && line.fixedLineSpacing > 0) {
      return line.fixedLineSpacing * scale
    }
    const maxRun = getMaxFontRun(line)
    if (!maxRun) return null
    const multiplier = convertSeewoLineSpacingToFontMultiplier(line.lineSpacing, maxRun)
    return multiplier ? maxRun.fontSize * scale * multiplier : null
  }
  const getLineHeight = (line: TextElement['textLines'][number]): string => {
    const lineHeightPx = getLineHeightPx(line)
    return lineHeightPx === null ? 'normal' : `${lineHeightPx}px`
  }
  /**
   * 官方 `HorizontalParagraph.AdaptLineSpace` 把每行字形框整体下移 `0.8 × RenderLineSpace`，
   * 再在行尾留 `0.2 × RenderLineSpace`；行高 = 字形框高 + RenderLineSpace。
   *
   * Chromium 的 `line-height` 却把剩余空间均分（上下各 0.5），因此同样的行高下浏览器
   * 会把文字画得比官方低若干像素。这里按官方字形框行高算出 `renderLineSpace`，再用
   * 经验偏移把整行字形上移，使其落到官方的基线位置（不改变行盒占位，后续行距不变）。
   */
  const getWpfLineBox = (line: TextElement['textLines'][number]) => {
    if (!line.fixedLineSpacing || line.fixedLineSpacing <= 0) return undefined
    let fontLineHeight = 0
    let maxFontSizePx = 0
    for (const run of line.textRuns) {
      if (!run.text || run.text.replace(/[\r\n]/g, '').length === 0) continue
      const size = (run.variants === 'Subscript' || run.variants === 'Superscript'
        ? run.fontSize * 0.7
        : run.fontSize) * scale
      const ratio = resolveWpfRenderingFontLineSpacing(run.fontFamily)
      fontLineHeight = Math.max(fontLineHeight, size * ratio)
      maxFontSizePx = Math.max(maxFontSizePx, size)
    }
    if (fontLineHeight <= 0) return undefined
    const lineHeightPx = line.fixedLineSpacing * scale
    const renderLineSpace = lineHeightPx - fontLineHeight
    // 实测拟合：Chromium 与官方 0.8/0.2 分配之间的整行偏移量。
    // 当 FixedLineSpacing 小于字形框（renderLineSpace ≤ 0）时官方是向上溢出，
    // 浏览器自然排布已与官方一致，不能再下移/上移。
    const baselineShift = renderLineSpace > 0
      ? Math.max(0, -0.3 * renderLineSpace + 0.241 * maxFontSizePx + 0.2)
      : 0
    return { lineHeightPx, fontLineHeight, renderLineSpace, baselineShift }
  }
  const justifyContent = (() => {
    switch (element.verticalTextAlignment) {
      case 'Center':
        return 'center'
      case 'Bottom':
        return 'flex-end'
      default:
        return 'flex-start'
    }
  })()
  const reflectionEffect = (() => {
    for (const line of textLines) {
      for (const run of line.textRuns) {
        if (run.textEffects?.reflection) {
          return run.textEffects.reflection
        }
      }
    }
    return undefined
  })()
  const hasReflection = !!reflectionEffect
  const reflectionOffset = hasReflection ? reflectionEffect.distance * scale : 0
  const reflectionOpacity = hasReflection ? reflectionEffect.opacity : 0
  const reflectionDepth = hasReflection ? Math.min(1, Math.max(reflectionEffect.depth, 0.1)) : 0
  const estimateLineContentHeight = (line: TextElement['textLines'][number]): number => {
    const maxRun = getMaxFontRun(line)
    const maxRunFontSize = maxRun ? maxRun.fontSize * scale : 16 * scale
    if (line.fixedLineSpacing && line.fixedLineSpacing > 0) {
      return line.fixedLineSpacing * scale
    }
    const multiplier = maxRun
      ? convertSeewoLineSpacingToFontMultiplier(line.lineSpacing, maxRun)
      : null
    if (multiplier) {
      return maxRunFontSize * multiplier
    }
    return maxRunFontSize * 1.2
  }
  const contentHeight = Math.max(
    textLines.reduce((sum, line) => sum + estimateLineContentHeight(line) + (line.spaceBefore || 0) * scale + (line.spaceAfter || 0) * scale, 0),
    1
  )
  const availableHeight = Math.max(mainHeight - containerPadding * 2, 0)
  const contentTopOffset = (() => {
    if (element.sizeToContent !== 'Manual' || availableHeight <= contentHeight) {
      return element.verticalTextAlignment === 'Top' ? textTopPadding : containerPadding
    }
    switch (element.verticalTextAlignment) {
      case 'Center':
        return containerPadding + (availableHeight - contentHeight) / 2
      case 'Bottom':
        return containerPadding + (availableHeight - contentHeight)
      default:
        return textTopPadding
    }
  })()
  const textBottom = contentTopOffset + contentHeight
  const reflectionVisibleHeight = contentHeight
  const reflectionFadeStop = hasReflection
    ? Math.min(95, Math.max(20, (1 - reflectionDepth) * 100))
    : 0
  const widthAndHeightAutoSizing = element.arrangingType !== 'Vertical'
    && element.sizeToContent === 'WidthAndHeight'
  const maxMeasuredLineWidth = widthAndHeightAutoSizing
    ? textLines.reduce((maxWidth, line) => {
      const marginLeftWidth = (line.marginLeft || 0) * scale
      const runsWidth = line.textRuns.reduce((sum, run) => sum + measureRunWidth(run, scale), 0)
      return Math.max(maxWidth, marginLeftWidth + runsWidth)
    }, 0)
    : 0
  const renderedWidth = widthAndHeightAutoSizing
    ? Math.max(baseWidth, Math.ceil(maxMeasuredLineWidth + textOuterPadding * 2))
    : baseWidth
  const textContainerStyle: CSSProperties = {
    width: renderedWidth,
    minHeight: mainHeight,
    height: mainHeight,
    boxSizing: 'border-box',
    paddingTop: textTopPadding,
    paddingBottom: textVerticalPadding,
    paddingLeft: textOuterPadding,
    paddingRight: textOuterPadding,
    overflow: 'visible',
    pointerEvents: 'none',
    display: 'flex',
    flexDirection: 'column',
    justifyContent,
    border: element.borderType && element.borderType !== 'None' && (element.borderThickness || 0) > 0 && element.borderColor && element.borderColor !== 'transparent' && element.borderColor !== 'rgba(0, 0, 0, 0)'
      ? `${(element.borderThickness || 0) * scale}px solid ${element.borderColor}`
      : undefined,
    backgroundColor: element.backgroundColor,
    transform: element.rotation ? `rotate(${element.rotation}deg)` : undefined,
    transformOrigin: 'center center',
    writingMode: element.arrangingType === 'Vertical' ? 'vertical-rl' : 'horizontal-tb'
  }
  const renderTextContent = () => (
    <>
      {textLines.map((line, lineIndex) => {
        const alignment = line.textAlignment.toLowerCase() as 'left' | 'center' | 'right'
        const basePaddingLeft = (line.marginLeft || 0) * scale
        const alignmentPaddingLeft = 0
        const alignmentPaddingRight = 0
        const hasRenderableText = line.textRuns.some(run => run.text.replace(/[\r\n]/g, '').length > 0)
        const lineHeightPx = getLineHeightPx(line)
        const explicitVisualLineCount = line.lines?.length ?? 0
        const wpfLineBox = getWpfLineBox(line)
        // 浏览器会在 line-height 之上再叠加字体外部行距，导致实际行高偏大；官方按
        // LineSpacing 计算出的行高是精确值，因此对已知换行结果显式锁定行盒高度。
        const explicitLineHeight = lineHeightPx !== null && explicitVisualLineCount === 1
          ? lineHeightPx
          : undefined
        return (
          <div
            key={lineIndex}
            style={{
              width: '100%',
              position: 'relative',
              top: wpfLineBox ? -wpfLineBox.baselineShift : undefined,
              height: explicitLineHeight,
              paddingLeft: basePaddingLeft + alignmentPaddingLeft,
              paddingRight: alignmentPaddingRight,
              textAlign: alignment,
              lineHeight: getLineHeight(line),
              whiteSpace: enableAutoWrap ? 'pre-wrap' : 'nowrap',
              wordBreak: enableAutoWrap ? 'break-word' : 'keep-all',
              overflowWrap: enableAutoWrap ? 'anywhere' : undefined,
              marginTop: (line.spaceBefore || 0) * scale,
              marginBottom: (line.spaceAfter || 0) * scale,
              direction: line.direction === 'RightToLeft' ? 'rtl' : 'ltr',
              textIndent: line.indentType === 'FirstLine' && (line.indent || 0) !== 0
                ? `${(line.indent || 0) * scale}px`
                : undefined
            }}
          >
            {(() => {
              const marker = markers[lineIndex]
              if (!marker) return null
              const hasIndent = (line.indent || line.marginLeft || 0) > 0
              if (hasIndent) {
                return (
                  <TextMarkerSpan marker={marker} line={line} scale={scale} absoluteLeft={alignmentPaddingLeft} />
                )
              }
              if (hasRenderableText) {
                return null
              }
              return (
                <TextMarkerSpan marker={marker} line={line} scale={scale} />
              )
            })()}
            {hasRenderableText
              ? (() => {
                const visualLines = sliceLineRunsByLineProperties(line.textRuns, line.lines)
                const isMultiLineProperty = Boolean(line.lines && line.lines.length > 1)
                const marker = markers[lineIndex]
                const hasIndent = (line.indent || line.marginLeft || 0) > 0
                const shouldRenderMarkerInFirstLine = Boolean(marker && !hasIndent)

                return visualLines.map((vLine, vLineIdx) => (
                  <span
                    key={vLineIdx}
                    style={{
                      display: isMultiLineProperty ? 'block' : 'inline',
                      height: isMultiLineProperty ? lineHeightPx ?? undefined : undefined,
                      whiteSpace: isMultiLineProperty ? 'pre' : (enableAutoWrap ? 'pre-wrap' : 'nowrap')
                    }}
                  >
                    {vLineIdx === 0 && shouldRenderMarkerInFirstLine && (
                      <TextMarkerSpan marker={marker!} line={line} scale={scale} />
                    )}
                    {vLine.runs.map((run, runIndex) => (
                      <span
                        key={runIndex}
                        style={{
                          fontFamily: buildFontFamily(run.fontFamily),
                          fontSize: (run.variants === 'Subscript' || run.variants === 'Superscript' ? run.fontSize * 0.7 : run.fontSize) * scale,
                          fontStyle: run.fontStyle,
                          fontWeight: run.fontWeight,
                          fontSynthesis: 'style weight',
                          color: buildTextGradient(run) ? 'transparent' : run.color,
                          backgroundImage: buildTextGradient(run),
                          backgroundClip: buildTextGradient(run) ? 'text' : undefined,
                          WebkitBackgroundClip: buildTextGradient(run) ? 'text' : undefined,
                          WebkitTextFillColor: buildTextGradient(run) ? 'transparent' : undefined,
                          opacity: (run.opacity ?? 1) * (run.gradient?.opacity ?? 1),
                          textDecoration: (() => {
                            const decs: string[] = []
                            if (run.decoration === 'Underline') decs.push('underline')
                            if (run.strikethrough) decs.push('line-through')
                            return decs.length > 0 ? decs.join(' ') : 'none'
                          })(),
                          textDecorationStyle: run.underlineStyle || 'solid',
                          textDecorationColor: run.underlineColor,
                          textEmphasis: run.emphasisMark ? 'filled circle' : undefined,
                          WebkitTextEmphasis: run.emphasisMark ? 'filled circle' : undefined,
                          verticalAlign: run.variants === 'Subscript' ? 'sub' : run.variants === 'Superscript' ? 'super' : undefined,
                          textShadow: getShadowStyle(run, scale),
                          WebkitTextStrokeWidth: getTextStrokeStyle(run, scale).WebkitTextStrokeWidth,
                          WebkitTextStrokeColor: getTextStrokeStyle(run, scale).WebkitTextStrokeColor,
                          whiteSpace: 'inherit',
                          wordBreak: enableAutoWrap ? 'inherit' : 'keep-all'
                        }}
                      >
                        {run.text}
                      </span>
                    ))}
                  </span>
                ))
              })()
              : (
                (() => {
                  const fallbackRun = line.textRuns[0]
                  const textStrokeStyle = fallbackRun ? getTextStrokeStyle(fallbackRun, scale) : {}
                  return (
                    <span
                      style={{
                        fontFamily: buildFontFamily(line.textRuns[0]?.fontFamily),
                        fontSize: (line.textRuns[0]?.fontSize || 16) * scale,
                        fontStyle: line.textRuns[0]?.fontStyle || 'normal',
                        fontWeight: line.textRuns[0]?.fontWeight || 'normal',
                        fontSynthesis: 'style weight',
                        color: line.textRuns[0]?.color || '#000000',
                        opacity: line.textRuns[0]?.opacity ?? 1,
                        textDecoration: line.textRuns[0]?.decoration === 'Underline' ? 'underline' : 'none',
                        textShadow: line.textRuns[0] ? getShadowStyle(line.textRuns[0], scale) : undefined,
                        WebkitTextStrokeWidth: textStrokeStyle.WebkitTextStrokeWidth,
                        WebkitTextStrokeColor: textStrokeStyle.WebkitTextStrokeColor,
                        whiteSpace: enableAutoWrap ? 'inherit' : 'pre',
                        wordBreak: enableAutoWrap ? 'inherit' : 'keep-all'
                      }}
                    >
                      {'\u00A0'}
                    </span>
                  )
                })()
              )}
          </div>
        )
      })}
    </>
  )
  return (
    <div
      style={{
        position: 'absolute',
        left: x * scale,
        top: y * scale,
        width: renderedWidth,
        height: mainHeight + (hasReflection ? reflectionVisibleHeight + reflectionOffset : 0),
        overflow: 'visible',
        pointerEvents: 'none'
      }}
    >
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          overflow: 'visible',
          ...textContainerStyle
        }}
      >
        {renderTextContent()}
      </div>
      {hasReflection && (
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: textBottom + reflectionVisibleHeight + reflectionOffset,
            width: renderedWidth,
            height: reflectionVisibleHeight,
            transform: 'scaleY(-1)',
            transformOrigin: 'center top',
            opacity: reflectionOpacity,
            WebkitMaskImage: `linear-gradient(to top, rgba(0,0,0,1) 0%, rgba(0,0,0,0) ${reflectionFadeStop.toFixed(0)}%)`,
            maskImage: `linear-gradient(to top, rgba(0,0,0,1) 0%, rgba(0,0,0,0) ${reflectionFadeStop.toFixed(0)}%)`,
            overflow: 'hidden',
            pointerEvents: 'none'
          }}
        >
          <div
            style={{
              marginTop: -contentTopOffset,
              ...textContainerStyle,
              minHeight: contentHeight,
              height: contentHeight,
              justifyContent: 'flex-start'
            }}
          >
            {renderTextContent()}
          </div>
        </div>
      )}
    </div>
  )
}

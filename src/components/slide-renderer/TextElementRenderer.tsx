import type { CSSProperties } from 'react'
import { useLayoutEffect, useRef, useState } from 'react'
import type { TextElement } from '../../enbx/parser'
import { buildFontFamily, getSyntheticBoldLetterSpacingPx } from '../../text/font-utils'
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
import { renderInlineText } from '../../text/emoji-text'

/**
 * 官方把上/下标整段 run 缩到 FontSize 的一半（实测 B02：30px → 15px，
 * 整行宽度 133px 与 0.5 倍完全吻合），而不是常见的 0.7 倍。
 */
const SCRIPT_VARIANT_SCALE = 0.5

/** 相对脚本字号，官方上标在 Chromium super 之上还需再抬高 1.2×，下标再压低 0.2×。 */
const SCRIPT_SUPER_EXTRA_EM = 1.2
const SCRIPT_SUB_EXTRA_EM = 0.2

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
  // Manual 文本框（Text 元素）的顶部内边距分两档：PPTX 导入课件会写死
  // FixedLineSpacing（固定行距），官方这类文本框整体再向下多留 10px；原生课件的
  // LineSpacing 倍率文本框没有这 10px。Height 自适应文本框两档都没有。
  const hasFixedLineSpacing = Boolean(textLines[0]?.fixedLineSpacing && textLines[0].fixedLineSpacing > 0)
  const textVerticalPadding = 10 * scale
  const textTopPadding = textVerticalPadding
    + (element.sizeToContent === 'Manual' && element.verticalTextAlignment === 'Top' && hasFixedLineSpacing
      ? 10 * scale
      : 0)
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
    const lineHeightPx = getLineHeightPx(line)
    const isFixed = Boolean(line.fixedLineSpacing && line.fixedLineSpacing > 0)
    if (!lineHeightPx || (!isFixed && !line.lineSpacing)) return undefined
    let fontLineHeight = 0
    let maxFontSizePx = 0
    for (const run of line.textRuns) {
      if (!run.text || run.text.replace(/[\r\n]/g, '').length === 0) continue
      const size = (run.variants === 'Subscript' || run.variants === 'Superscript'
        ? run.fontSize * SCRIPT_VARIANT_SCALE
        : run.fontSize) * scale
      const ratio = resolveWpfRenderingFontLineSpacing(run.fontFamily)
      fontLineHeight = Math.max(fontLineHeight, size * ratio)
      maxFontSizePx = Math.max(maxFontSizePx, size)
    }
    if (fontLineHeight <= 0) return undefined
    const renderLineSpace = lineHeightPx - fontLineHeight
    // 官方把字形框从行顶下移 0.8 × RenderLineSpace；Chromium 把剩余空间上下均分
    // （各 0.5），因此默认位置比官方高 0.3 × RenderLineSpace。
    // 固定行距另叠加字号相关的经验项（实测拟合），LineSpacing 分支直接用理论值。
    // 返回值为整行的 CSS `top` 偏移，正值向下。
    const lineOffsetPx = isFixed
      ? (renderLineSpace > 0
        ? -Math.max(0, -0.3 * renderLineSpace + 0.241 * maxFontSizePx + 0.2)
        : 0)
      : (renderLineSpace > 0 ? 0.3 * renderLineSpace : 0)
    return { lineHeightPx, fontLineHeight, renderLineSpace, lineOffsetPx }
  }
  const justifyContentBase = (() => {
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
    textLines.reduce((sum, line, index) => sum + estimateLineContentHeight(line)
      + (index === 0 ? 0 : (line.spaceBefore || 0) * scale) + (line.spaceAfter || 0) * scale, 0),
    1
  )
  const availableHeight = Math.max(mainHeight - containerPadding * 2, 0)
  // 内容高于文本框时，Chromium 的 `justify-content: center` 会把溢出量均分到上下两侧，
  // 而官方的 TextBlock 从内边距顶部开始排版（只向下溢出），因此必须改为顶部对齐。
  // 换行由浏览器决定（原生课件不提供每行换行结果），只能渲染后实测子元素总高。
  const containerRef = useRef<HTMLDivElement>(null)
  const [contentOverflows, setContentOverflows] = useState(false)
  useLayoutEffect(() => {
    const container = containerRef.current
    if (!container) return
    const style = getComputedStyle(container)
    const paddingTop = parseFloat(style.paddingTop) || 0
    const paddingBottom = parseFloat(style.paddingBottom) || 0
    const available = container.clientHeight - paddingTop - paddingBottom
    const total = Array.from(container.children).reduce((sum, child) => {
      const childStyle = getComputedStyle(child)
      return sum + child.getBoundingClientRect().height
        + (parseFloat(childStyle.marginTop) || 0)
        + (parseFloat(childStyle.marginBottom) || 0)
    }, 0)
    setContentOverflows(total > available + 0.5)
  }, [element, scale])
  const justifyContent = contentOverflows ? 'flex-start' : justifyContentBase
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
        const alignment = line.textAlignment.toLowerCase() as 'left' | 'center' | 'right' | 'justify'
        const isJustify = alignment === 'justify'
        const basePaddingLeft = (line.marginLeft || 0) * scale
        const alignmentPaddingLeft = 0
        const alignmentPaddingRight = 0
        const hasRenderableText = line.textRuns.some(run => run.text.replace(/[\r\n]/g, '').length > 0)
        const lineHeightPx = getLineHeightPx(line)
        const explicitVisualLineCount = line.lines?.length ?? 0
        const wpfLineBox = getWpfLineBox(line)
        // 行盒中的「strut」默认取父容器的 16px 字号。多字号混排时（如 16px 容器内
        // 24px run），不同字号的 half-leading 不同，按基线对齐后整行会被撑高约 3px。
        // 官方按该行最大字号计算行高，这里让 strut 与最大 run 同字体同字号。
        const strutRun = getMaxFontRun(line)
        const strutFontSize = strutRun
          ? (strutRun.variants === 'Subscript' || strutRun.variants === 'Superscript'
            ? strutRun.fontSize * SCRIPT_VARIANT_SCALE
            : strutRun.fontSize) * scale
          : undefined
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
              top: wpfLineBox ? wpfLineBox.lineOffsetPx : undefined,
              height: explicitLineHeight,
              paddingLeft: basePaddingLeft + alignmentPaddingLeft,
              paddingRight: alignmentPaddingRight,
              textAlign: isJustify ? 'justify' : alignment,
              // 官方 WPF 的 Justify 会把最后一行（含单行）也拉伸到整行宽度，并按字符
              // 分配间距；CSS 默认只两端对齐非末行，需要显式打开末行与字符级对齐。
              textAlignLast: isJustify ? 'justify' : undefined,
              textJustify: isJustify ? 'inter-character' : undefined,
              fontFamily: buildFontFamily(strutRun?.fontFamily),
              fontSize: strutFontSize,
              fontStyle: strutRun?.fontStyle,
              fontWeight: strutRun?.fontWeight,
              fontSynthesis: 'style weight',
              lineHeight: getLineHeight(line),
              whiteSpace: enableAutoWrap ? 'pre-wrap' : 'nowrap',
              wordBreak: enableAutoWrap ? 'break-word' : 'keep-all',
              overflowWrap: enableAutoWrap ? 'anywhere' : undefined,
              // 官方 `HorizontalTextLayer.LayoutLineVisuals` 对第一个段落忽略 ParagraphBefore。
              marginTop: lineIndex === 0 ? 0 : (line.spaceBefore || 0) * scale,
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
                    {vLine.runs.map((run, runIndex) => {
                      const isScript = run.variants === 'Subscript' || run.variants === 'Superscript'
                      const runFontSizePx = (isScript ? run.fontSize * SCRIPT_VARIANT_SCALE : run.fontSize) * scale
                      // 官方上/下标除了缩到 0.5 倍，基线移动量也比 Chromium 的 super/sub 更大：
                      // 实测 B02 上标还需再抬高约 1.2×脚本字号，下标再压低约 0.2×脚本字号。
                      const scriptShiftPx = isScript
                        ? (run.variants === 'Superscript' ? -SCRIPT_SUPER_EXTRA_EM : SCRIPT_SUB_EXTRA_EM) * runFontSizePx
                        : 0
                      return (
                      <span
                        key={runIndex}
                        style={{
                          fontFamily: buildFontFamily(run.fontFamily),
                          fontSize: runFontSizePx,
                          fontStyle: run.fontStyle,
                          fontWeight: run.fontWeight,
                          fontSynthesis: 'style weight',
                          letterSpacing: getSyntheticBoldLetterSpacingPx(
                            run.fontFamily,
                            run.fontWeight,
                            runFontSizePx
                          ),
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
                          // 官方下划线比 Chromium 默认更细且离基线更远（实测 30px 字号：2px 粗、下移约 2px）。
                          textDecorationThickness: run.decoration === 'Underline' || run.strikethrough
                            ? `${Math.max(1, Math.round(runFontSizePx / 15))}px`
                            : undefined,
                          textUnderlineOffset: run.decoration === 'Underline'
                            ? `${runFontSizePx / 6}px`
                            : undefined,
                          textEmphasis: run.emphasisMark ? 'filled circle' : undefined,
                          WebkitTextEmphasis: run.emphasisMark ? 'filled circle' : undefined,
                          verticalAlign: run.variants === 'Subscript' ? 'sub' : run.variants === 'Superscript' ? 'super' : undefined,
                          position: isScript ? 'relative' : undefined,
                          top: isScript ? scriptShiftPx : undefined,
                          textShadow: getShadowStyle(run, scale),
                          WebkitTextStrokeWidth: getTextStrokeStyle(run, scale).WebkitTextStrokeWidth,
                          WebkitTextStrokeColor: getTextStrokeStyle(run, scale).WebkitTextStrokeColor,
                          whiteSpace: 'inherit',
                          wordBreak: enableAutoWrap ? 'inherit' : 'keep-all'
                        }}
                      >
                        {renderInlineText(run.text)}
                      </span>
                      )
                    })}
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
                        letterSpacing: getSyntheticBoldLetterSpacingPx(
                          line.textRuns[0]?.fontFamily,
                          line.textRuns[0]?.fontWeight,
                          (line.textRuns[0]?.fontSize || 16) * scale
                        ),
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
        ref={containerRef}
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

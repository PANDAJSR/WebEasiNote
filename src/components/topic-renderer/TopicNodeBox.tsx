import type { ReactNode } from 'react'
import { resolveTextMarkers } from '../../text/text-markers'
import { buildFontFamily } from '../../text/font-utils'
import { renderEmojiText } from '../../text/emoji-text'
import type { TextLine, TextRun } from '../../types'
import {
  buildTextGradient,
  estimateTextBlockSize,
  getLineHeight,
  getShadowStyle,
  getTextStrokeStyle
} from './text-style-utils'
import {
  CHILD_NODE_EXTRA_WIDTH,
  FIRST_LEVEL_NODE_EXTRA_WIDTH,
  ROOT_NODE_EXTRA_WIDTH
} from './layout'

interface TopicNodeBoxProps {
  x: number
  y: number
  width: number
  height: number
  title: string
  textLines: TextLine[]
  fillColor: string
  strokeColor: string
  textColor: string
  textAlignment: 'Left' | 'Center' | 'Right'
  fontFamily: string
  fontSize: number
  scale: number
  isRoot?: boolean
  level?: number
  arrangingType?: 'Horizontal' | 'Vertical' | 'Mongolian'
}

export function TopicNodeBox({
  x,
  y,
  width,
  height,
  title,
  textLines,
  fillColor,
  strokeColor,
  textColor,
  textAlignment,
  fontFamily,
  fontSize,
  scale,
  isRoot = false,
  level = 1,
  arrangingType = 'Horizontal'
}: TopicNodeBoxProps) {
  const resolvedLines = textLines.length > 0
    ? textLines
    : (() => {
      const fallbackRun: TextRun = {
        text: title,
        fontFamily,
        fontSize,
        fontStyle: 'normal',
        fontWeight: isRoot ? 'bold' : 'normal',
        color: textColor,
        opacity: 1,
        decoration: 'None'
      }
      const fallbackLine: TextLine = {
        textRuns: [fallbackRun],
        textAlignment,
        textMarker: 'None',
        indent: 0,
        indentLevel: 0,
        indentType: 'FirstLine',
        marginLeft: 0,
        direction: 'LeftToRight',
        lineSpacing: 1.1,
        spaceBefore: 0,
        spaceAfter: 0
      }
      return [fallbackLine]
    })()
  const markers = resolveTextMarkers(resolvedLines)

  const reflectionEffect = (() => {
    for (const line of resolvedLines) {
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
  const reflectionFadeStop = hasReflection
    ? Math.min(95, Math.max(20, (1 - reflectionDepth) * 100))
    : 0
  const estimatedTextHeight = estimateTextBlockSize(resolvedLines, title, fontSize).height * scale
  const isVerticalArranging = arrangingType === 'Mongolian' || arrangingType === 'Vertical'

  // 官方 `ArrangingType=Mongolian` 竖排：每个字符占一个行高，自上而下堆叠；
  // 多个 `TextLine` 作为并列的列（从左到右）。列宽固定为行高，字符水平居中。
  const renderVerticalContent = (): ReactNode => (
    <>
      {resolvedLines.map((line, lineIndex) => {
        const runsWithText = line.textRuns.filter(run => run.text.replace(/[\r\n]/g, '').length > 0)
        const columnAdvance = Math.max(
          ...line.textRuns.map(run => run.fontSize || fontSize),
          fontSize
        ) * scale
        return (
          <div
            key={lineIndex}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              flex: '0 0 auto',
              width: columnAdvance,
              marginTop: (line.spaceBefore || 0) * scale,
              marginBottom: (line.spaceAfter || 0) * scale
            }}
          >
            {runsWithText.length > 0
              ? runsWithText.map((run, runIndex) => {
                const gradient = buildTextGradient(run)
                const opacity = (run.opacity ?? 1) * (run.gradient?.opacity ?? 1)
                const textStrokeStyle = getTextStrokeStyle(run, scale)
                const advance = (run.fontSize || fontSize) * scale
                const chars = Array.from(run.text.replace(/[\r\n]/g, ''))
                return chars.map((ch, charIndex) => (
                  <span
                    key={`${runIndex}-${charIndex}`}
                    style={{
                      display: 'block',
                      width: advance,
                      height: advance,
                      lineHeight: `${advance}px`,
                      textAlign: 'center',
                      whiteSpace: 'pre',
                      fontFamily: buildFontFamily(run.fontFamily || fontFamily),
                      fontSize: (run.fontSize || fontSize) * scale,
                      fontStyle: run.fontStyle || 'normal',
                      fontWeight: run.fontWeight || 'normal',
                      fontSynthesis: 'style weight',
                      color: gradient ? 'transparent' : (run.color || textColor),
                      backgroundImage: gradient,
                      backgroundClip: gradient ? 'text' : undefined,
                      WebkitBackgroundClip: gradient ? 'text' : undefined,
                      WebkitTextFillColor: gradient ? 'transparent' : undefined,
                      opacity,
                      textDecoration: run.decoration === 'Underline' ? 'underline' : 'none',
                      textShadow: getShadowStyle(run, scale),
                      WebkitTextStrokeWidth: textStrokeStyle.WebkitTextStrokeWidth,
                      WebkitTextStrokeColor: textStrokeStyle.WebkitTextStrokeColor
                    }}
                  >
                    {ch}
                  </span>
                ))
              })
              : <span style={{ display: 'block', height: columnAdvance }} />}
          </div>
        )
      })}
    </>
  )

  const renderTextContent = (): ReactNode => (
    <>
      {resolvedLines.map((line, lineIndex) => {
        const lineAlignment = (line.textAlignment || textAlignment).toLowerCase() as 'left' | 'center' | 'right'
        const hasRenderableText = line.textRuns.some(run => run.text.replace(/[\r\n]/g, '').length > 0)
        const firstRun = line.textRuns[0]

        return (
          <div
            key={lineIndex}
            style={{
              width: '100%',
              position: 'relative',
              paddingLeft: (line.marginLeft || 0) * scale,
              textAlign: lineAlignment,
              lineHeight: getLineHeight(line, scale),
              marginTop: (line.spaceBefore || 0) * scale,
              marginBottom: (line.spaceAfter || 0) * scale,
              direction: line.direction === 'RightToLeft' ? 'rtl' : 'ltr',
              whiteSpace: 'pre',
              textIndent: line.indentType === 'FirstLine' && (line.indent || 0) !== 0
                ? `${(line.indent || 0) * scale}px`
                : undefined
            }}
          >
            {(() => {
              const marker = markers[lineIndex]
              if (!marker) return null
              const markerWidth = Math.max((line.indent || line.marginLeft || 0) * scale, 12 * scale)
              return (
                <span
                  style={{
                    position: 'absolute',
                    left: 0,
                    top: 0,
                    width: markerWidth,
                    textAlign: 'right',
                    paddingRight: 2 * scale,
                    fontFamily: marker.fontFamily,
                    fontSize: (line.textMarkerStyle?.fontSize || firstRun?.fontSize || fontSize) * scale,
                    color: firstRun?.color || textColor,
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
              ? line.textRuns.map((run, runIndex) => {
                const gradient = buildTextGradient(run)
                const opacity = (run.opacity ?? 1) * (run.gradient?.opacity ?? 1)
                const textStrokeStyle = getTextStrokeStyle(run, scale)
                return (
                  <span
                    key={runIndex}
                    style={{
                      fontFamily: buildFontFamily(run.fontFamily || fontFamily),
                      fontSize: (run.fontSize || fontSize) * scale,
                      fontStyle: run.fontStyle || 'normal',
                      fontWeight: run.fontWeight || 'normal',
                      fontSynthesis: 'style weight',
                      color: gradient ? 'transparent' : (run.color || textColor),
                      backgroundImage: gradient,
                      backgroundClip: gradient ? 'text' : undefined,
                      WebkitBackgroundClip: gradient ? 'text' : undefined,
                      WebkitTextFillColor: gradient ? 'transparent' : undefined,
                      opacity,
                      textDecoration: run.decoration === 'Underline' ? 'underline' : 'none',
                      textShadow: getShadowStyle(run, scale),
                      WebkitTextStrokeWidth: textStrokeStyle.WebkitTextStrokeWidth,
                      WebkitTextStrokeColor: textStrokeStyle.WebkitTextStrokeColor,
                      whiteSpace: 'pre'
                    }}
                  >
                    {renderEmojiText(run.text)}
                  </span>
                )
              })
              : (
                <span
                  style={{
                    fontFamily: buildFontFamily(firstRun?.fontFamily || fontFamily),
                    fontSize: (firstRun?.fontSize || fontSize) * scale,
                    fontStyle: firstRun?.fontStyle || 'normal',
                    fontWeight: firstRun?.fontWeight || 'normal',
                    color: firstRun?.color || textColor,
                    opacity: firstRun?.opacity ?? 1,
                    textDecoration: firstRun?.decoration === 'Underline' ? 'underline' : 'none',
                    textShadow: firstRun ? getShadowStyle(firstRun, scale) : undefined,
                    whiteSpace: 'pre'
                  }}
                >
                  {'\u00A0'}
                </span>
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
        width: width * scale,
        height: height * scale + (hasReflection ? estimatedTextHeight + reflectionOffset : 0),
        pointerEvents: 'none',
        overflow: 'visible'
      }}
    >
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: width * scale,
          height: height * scale,
          border: `${1 * scale}px solid ${strokeColor}`,
          borderRadius: (isRoot ? 14 : 4) * scale,
          backgroundColor: fillColor,
          boxSizing: 'border-box',
          display: 'flex',
          flexDirection: isVerticalArranging ? 'row' : 'column',
          justifyContent: 'center',
          alignItems: isVerticalArranging ? 'center' : undefined,
          // 官方节点外框在文本两侧留对称内边距：根节点 (55-2)/2，
          // 一级节点 (34-2)/2，更深层 (37-2)/2（`extra` 已包含 1px 边框）。
          // 文本因此天然居中；多行文本仍按各自 `TextAlignment` 对齐。
          padding: isRoot
            ? `0 ${((ROOT_NODE_EXTRA_WIDTH - 2) / 2) * scale}px`
            : `0 ${(((level <= 1 ? FIRST_LEVEL_NODE_EXTRA_WIDTH : CHILD_NODE_EXTRA_WIDTH) - 2) / 2) * scale}px`,
          pointerEvents: 'none',
          overflow: 'visible'
        }}
      >
        {isVerticalArranging ? renderVerticalContent() : renderTextContent()}
      </div>

      {hasReflection && (
        <div
          style={{
            position: 'absolute',
            left: 4 * scale,
            top: height * scale + reflectionOffset,
            width: width * scale - 8 * scale,
            height: estimatedTextHeight,
            transform: 'scaleY(-1)',
            transformOrigin: 'center top',
            opacity: reflectionOpacity,
            WebkitMaskImage: `linear-gradient(to top, rgba(0,0,0,1) 0%, rgba(0,0,0,0) ${reflectionFadeStop.toFixed(0)}%)`,
            maskImage: `linear-gradient(to top, rgba(0,0,0,1) 0%, rgba(0,0,0,0) ${reflectionFadeStop.toFixed(0)}%)`,
            overflow: 'hidden'
          }}
        >
          <div>{renderTextContent()}</div>
        </div>
      )}
    </div>
  )
}

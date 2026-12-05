import type { CSSProperties } from 'react'
import { buildFontFamily } from '../../text/font-utils'
import { convertSeewoLineSpacingToFontMultiplier, convertSeewoLineSpacingToMultiplier } from '../../text/line-spacing'
import type { TextLine } from '../../types'

const TOPIC_TEXT_LINE_HEIGHT = 1.1
// 官方竖排节点：列宽（横向厚度）= 行高 + 10，与横排节点的行高 + 10 对称。
const TOPIC_VERTICAL_THICKNESS_PADDING = 10

function estimateSingleLineTextWidth(text: string, fontSize: number): number {
  let widthEm = 0
  for (const ch of text) {
    if (/[\u0000-\u00ff]/.test(ch)) {
      widthEm += 0.56
    } else {
      widthEm += 1
    }
  }
  return Math.max(0, widthEm * fontSize)
}

let measureCanvas: HTMLCanvasElement | null = null

/**
 * 用浏览器实测文本宽度（与节点实际渲染字体一致）。纯文本按 0.56em/1em 的
 * 估算对中文够用，但对 Times New Roman 等西文字体明显偏宽，会让 `Unit 1`
 * 这类英文思维导图节点被撑大。
 */
function measureRunTextWidth(
  run: TextLine['textRuns'][number],
  fallbackFontSize: number
): number {
  const text = run.text.replace(/[\r\n]/g, '')
  const fontSize = run.fontSize || fallbackFontSize
  if (!text) return 0
  if (typeof document === 'undefined') {
    return estimateSingleLineTextWidth(text, fontSize)
  }
  measureCanvas ||= document.createElement('canvas')
  const ctx = measureCanvas.getContext('2d')
  if (!ctx) return estimateSingleLineTextWidth(text, fontSize)
  ctx.font = `${run.fontStyle || 'normal'} ${run.fontWeight || 'normal'} ${fontSize}px ${buildFontFamily(run.fontFamily) || 'sans-serif'}`
  return ctx.measureText(text).width
}

function getLineStrutRun(line: TextLine, fallbackFontSize: number) {
  const maxRun = line.textRuns.reduce(
    (max, run) => (run.fontSize > max.fontSize ? run : max),
    line.textRuns[0]
  )
  return { maxRun, fontSize: maxRun?.fontSize || fallbackFontSize }
}

function estimateLineHeight(line: TextLine, fallbackFontSize: number): number {
  if (Number.isFinite(line.fixedLineSpacing) && (line.fixedLineSpacing as number) > 0) {
    return line.fixedLineSpacing as number
  }
  const { maxRun, fontSize } = getLineStrutRun(line, fallbackFontSize)
  const multiplier = convertSeewoLineSpacingToFontMultiplier(line.lineSpacing, {
    fontFamily: maxRun?.fontFamily,
    fontWeight: maxRun?.fontWeight,
    fontStyle: maxRun?.fontStyle
  })
  return multiplier ? fontSize * multiplier : fontSize * TOPIC_TEXT_LINE_HEIGHT
}

/** 单行行高的数值（px），横排的行距与竖排的字符步进共用。 */
export function resolveLineHeightPx(line: TextLine, fallbackFontSize: number): number {
  return estimateLineHeight(line, fallbackFontSize)
}

/**
 * 官方 `ArrangingType=Mongolian`（竖排）文本块尺寸：
 * - 宽度 = 单列横向厚度（字体 + 内边距）
 * - 高度 = 字符自上而下累加
 * 实测（40px 华文中宋）：字符步进等于字号 40px；`ContentHeight` 为
 * `字数 × 字号 + 上下内边距`（根节点约 +22，其他约 +10）。
 * 官方保存的 `ContentWidth/ContentHeight` 与渲染结果一致，优先使用。
 */
export function estimateVerticalTextBlockSize(
  textLines: TextLine[],
  fallbackText: string,
  fallbackFontSize: number
): { width: number; height: number } {
  if (textLines.length === 0) {
    const lines = fallbackText.split(/\r\n|\r|\n/)
    const longest = Math.max(...lines.map(line => Array.from(line).length), 0)
    return {
      width: fallbackFontSize + TOPIC_VERTICAL_THICKNESS_PADDING,
      height: Math.max(longest * fallbackFontSize, fallbackFontSize)
    }
  }

  let thickness = fallbackFontSize
  let length = 0
  for (const line of textLines) {
    const lineFontSize = line.textRuns.reduce(
      (max, run) => Math.max(max, run.fontSize || fallbackFontSize),
      fallbackFontSize
    )
    thickness = Math.max(thickness, lineFontSize)
    let lineLength = 0
    if (line.textRuns.length === 0) {
      lineLength = lineFontSize
    } else {
      for (const run of line.textRuns) {
        const text = run.text.replace(/[\r\n]/g, '')
        lineLength += Array.from(text).length * (run.fontSize || fallbackFontSize)
      }
    }
    length = Math.max(length, lineLength)
  }

  return {
    width: thickness + TOPIC_VERTICAL_THICKNESS_PADDING,
    height: Math.max(length, fallbackFontSize)
  }
}

export function estimateTextBlockSize(
  textLines: TextLine[],
  fallbackText: string,
  fallbackFontSize: number
): { width: number; height: number } {
  if (textLines.length === 0) {
    const lines = fallbackText.split(/\r\n|\r|\n/)
    const longestLineWidth = Math.max(
      ...lines.map(line => estimateSingleLineTextWidth(line, fallbackFontSize)),
      0
    )
    return {
      width: longestLineWidth,
      height: Math.max(lines.length, 1) * fallbackFontSize * TOPIC_TEXT_LINE_HEIGHT
    }
  }

  const lineWidths = textLines.map(line => {
    if (line.textRuns.length === 0) return 0
    return line.textRuns.reduce(
      (sum, run) => sum + measureRunTextWidth(run, fallbackFontSize),
      0
    )
  })
  const width = Math.max(...lineWidths, 0)
  const height = textLines.reduce(
    (sum, line) => sum + estimateLineHeight(line, fallbackFontSize) + (line.spaceBefore || 0) + (line.spaceAfter || 0),
    0
  )

  return { width, height: Math.max(height, fallbackFontSize * TOPIC_TEXT_LINE_HEIGHT) }
}

export function toLatin(value: number, lower = false): string {
  let n = value
  let result = ''
  while (n > 0) {
    n -= 1
    result = String.fromCharCode(65 + (n % 26)) + result
    n = Math.floor(n / 26)
  }
  return lower ? result.toLowerCase() : result
}

export function toCircleNumber(value: number): string {
  const circleNumbers = ['⓪', '①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩', '⑪', '⑫', '⑬', '⑭', '⑮', '⑯', '⑰', '⑱', '⑲', '⑳']
  return circleNumbers[value] || `${value}`
}

export function getLineHeight(line: TextLine, scale: number): string {
  if (Number.isFinite(line.fixedLineSpacing) && (line.fixedLineSpacing as number) > 0) {
    return `${(line.fixedLineSpacing as number) * scale}px`
  }
  const multiplier = convertSeewoLineSpacingToMultiplier(line.lineSpacing)
  if (multiplier) {
    return `${multiplier}`
  }
  return `${TOPIC_TEXT_LINE_HEIGHT}`
}

export function buildTextGradient(run: TextLine['textRuns'][number]): string | undefined {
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

export function getShadowStyle(run: TextLine['textRuns'][number], scale: number): string | undefined {
  const shadow = run.textEffects?.shadow
  if (!shadow) return undefined

  const radians = (shadow.direction * Math.PI) / 180
  const offsetX = Math.cos(radians) * shadow.distance * scale
  const offsetY = -Math.sin(radians) * shadow.distance * scale
  let shadowColor = shadow.color
  if (shadow.color.startsWith('rgba(')) {
    shadowColor = shadow.color.replace(/,\s*([0-9.]+)\)$/, (_, alpha) => `, ${(parseFloat(alpha) * shadow.opacity).toFixed(2)})`)
  } else if (shadow.color.startsWith('rgb(')) {
    shadowColor = shadow.color.replace('rgb(', 'rgba(').replace(')', `, ${shadow.opacity.toFixed(2)})`)
  } else if (shadow.color.startsWith('#') && shadow.color.length === 7) {
    const r = parseInt(shadow.color.slice(1, 3), 16)
    const g = parseInt(shadow.color.slice(3, 5), 16)
    const b = parseInt(shadow.color.slice(5, 7), 16)
    shadowColor = `rgba(${r}, ${g}, ${b}, ${shadow.opacity.toFixed(2)})`
  }

  return `${offsetX.toFixed(2)}px ${offsetY.toFixed(2)}px ${(shadow.blur * scale).toFixed(2)}px ${shadowColor}`
}

export function mergeOpacityToColor(color: string, opacity: number): string {
  const normalizedOpacity = Math.min(1, Math.max(0, opacity))
  if (color.startsWith('rgba(')) {
    return color.replace(
      /,\s*([0-9.]+)\)$/,
      (_, alpha) => `, ${(parseFloat(alpha) * normalizedOpacity).toFixed(2)})`
    )
  }
  if (color.startsWith('rgb(')) {
    return color.replace('rgb(', 'rgba(').replace(')', `, ${normalizedOpacity.toFixed(2)})`)
  }
  if (color.startsWith('#') && color.length === 7) {
    const r = parseInt(color.slice(1, 3), 16)
    const g = parseInt(color.slice(3, 5), 16)
    const b = parseInt(color.slice(5, 7), 16)
    return `rgba(${r}, ${g}, ${b}, ${normalizedOpacity.toFixed(2)})`
  }
  return color
}

export function getTextStrokeStyle(
  run: TextLine['textRuns'][number],
  scale: number
): Pick<CSSProperties, 'WebkitTextStrokeColor' | 'WebkitTextStrokeWidth'> {
  const frame = run.textEffects?.frame
  if (!frame || frame.thickness <= 0) {
    return {
      WebkitTextStrokeColor: undefined,
      WebkitTextStrokeWidth: undefined
    }
  }

  return {
    WebkitTextStrokeColor: mergeOpacityToColor(frame.color, frame.opacity),
    WebkitTextStrokeWidth: `${(frame.thickness * scale).toFixed(2)}px`
  }
}

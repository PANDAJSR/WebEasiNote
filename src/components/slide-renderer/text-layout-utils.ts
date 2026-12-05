import type { TextElement } from '../../types'
import { buildFontFamily } from '../../text/font-utils'

let textMeasureCanvas: HTMLCanvasElement | null = null

export function measureRunWidth(
  run: TextElement['textLines'][number]['textRuns'][number],
  scale: number
): number {
  const content = run.text.replace(/\r/g, '')
  if (!content) return 0
  if (typeof document === 'undefined') {
    return content.length * run.fontSize * scale
  }
  textMeasureCanvas ||= document.createElement('canvas')
  const ctx = textMeasureCanvas.getContext('2d')
  if (!ctx) {
    return content.length * run.fontSize * scale
  }
  const fontStyle = run.fontStyle || 'normal'
  const fontWeight = run.fontWeight || 'normal'
  const fontFamily = buildFontFamily(run.fontFamily) || 'sans-serif'
  ctx.font = `${fontStyle} ${fontWeight} ${(run.fontSize * scale).toFixed(4)}px ${fontFamily}`
  return ctx.measureText(content).width
}

interface VisualLine {
  runs: TextElement['textLines'][number]['textRuns']
}

export function sliceLineRunsByLineProperties(
  textRuns: TextElement['textLines'][number]['textRuns'],
  lineProperties?: Array<{ startOffset: number; length: number }>
): VisualLine[] {
  if (!lineProperties || lineProperties.length <= 1) {
    return [{ runs: textRuns }]
  }

  // 官方 `LineProperty.StartOffset/Length` 以「码点（字符）」计数，而不是 JS 字符串
  // 的 UTF-16 编码单元。含增补平面字符（如 emoji、CJK 扩展 B 的 `𠮷`）时，二者
  // 每个字符相差 1，按字符串下标切分会把换行位置整体前移，导致整段文字错行。
  // 因此按码点切分。
  const breakOffsets = lineProperties.slice(1).map(p => p.startOffset)
  const visualLines: VisualLine[] = []
  let currentRuns: TextElement['textLines'][number]['textRuns'] = []
  let currentCodePointOffset = 0
  let breakIndex = 0

  for (const run of textRuns) {
    const codePoints = Array.from(run.text)
    let localOffset = 0

    while (
      breakIndex < breakOffsets.length &&
      breakOffsets[breakIndex] <= currentCodePointOffset + codePoints.length
    ) {
      const localBreak = breakOffsets[breakIndex] - currentCodePointOffset
      if (localBreak > localOffset) {
        currentRuns.push({ ...run, text: codePoints.slice(localOffset, localBreak).join('') })
      }
      visualLines.push({ runs: currentRuns })
      currentRuns = []
      localOffset = localBreak
      breakIndex += 1
      // 换行点在当前 run 末尾：剩余部分从下一个 run 继续。
      if (localOffset >= codePoints.length) break
    }

    const rest = codePoints.slice(localOffset).join('')
    if (rest.length > 0) {
      currentRuns.push({ ...run, text: rest })
    }
    currentCodePointOffset += codePoints.length
  }

  if (currentRuns.length > 0 || visualLines.length === 0) {
    visualLines.push({ runs: currentRuns })
  }

  return visualLines
}

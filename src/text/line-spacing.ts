import { buildFontFamily } from './font-utils'

export const XML_LINE_SPACING_TO_CSS_MULTIPLIER_FACTOR = 1 / 8

export interface LineSpacingFontInfo {
  fontFamily?: string
  fontWeight?: string
  fontStyle?: string
}

const fontLineSpacingRatioCache = new Map<string, number>()
const MEASURE_FONT_SIZE = 1000

/**
 * 读取字体自身的行高比例（WPF FontFamily.LineSpacing）。
 *
 * 官方 Cvte.Windows.TextEditorPlus.Utils.LineSpaceHelper.CalcRenderLineSpace 会先取
 * FontFamily.LineSpacing，再计算额外行距；因此行距必须以字体度量为基础，而不能只按
 * LineSpacing 数值做固定倍数映射。
 *
 * 注意：canvas 的 fontBoundingBox 使用 OS/2 win 度量（如 KaiTi 为 1.0、Times 为 1.107），
 * 而 WPF 的 LineSpacing 使用 hhea 度量（KaiTi 1.141、Times 1.150）。浏览器在
 * line-height: normal 时恰好使用 hhea 度量，因此这里用 DOM 行盒高度来测量。
 */
export function measureFontLineSpacingRatio(font: LineSpacingFontInfo): number {
  const family = buildFontFamily(font.fontFamily) || 'sans-serif'
  const fontStyle = font.fontStyle || 'normal'
  const fontWeight = font.fontWeight || 'normal'
  const key = `${fontStyle}|${fontWeight}|${family}`
  const cached = fontLineSpacingRatioCache.get(key)
  if (cached !== undefined) return cached

  if (typeof document === 'undefined' || !document.body) return 1.2

  try {
    const probe = document.createElement('div')
    probe.textContent = 'Hg'
    probe.style.cssText = [
      'position:absolute',
      'left:-99999px',
      'top:0',
      'visibility:hidden',
      'pointer-events:none',
      'white-space:pre',
      `font-style:${fontStyle}`,
      `font-weight:${fontWeight}`,
      `font-size:${MEASURE_FONT_SIZE}px`,
      `font-family:${family}`,
      'line-height:normal'
    ].join(';')
    document.body.appendChild(probe)
    const ratio = probe.getBoundingClientRect().height / MEASURE_FONT_SIZE
    probe.remove()
    const resolved = Number.isFinite(ratio) && ratio > 0 ? ratio : 1.2
    fontLineSpacingRatioCache.set(key, resolved)
    return resolved
  } catch {
    return 1.2
  }
}

/**
 * 将 XML LineSpacing 按官方 TextEditorPlus 规则换算为相对字号的 line-height 倍数。
 *
 * 官方：lineHeight = fontSize * fontLineSpacing * (lineSpacing + 9) / 10
 */
export function convertSeewoLineSpacingToFontMultiplier(
  lineSpacing: number | undefined,
  font: LineSpacingFontInfo
): number | null {
  if (!lineSpacing || lineSpacing <= 0) return null

  return measureFontLineSpacingRatio(font) * (lineSpacing + 9) / 10
}

/**
 * 旧版固定倍数换算，保留给尚未迁移的思维导图等渲染路径。
 */
export function convertSeewoLineSpacingToMultiplier(lineSpacing?: number): number | null {
  if (!lineSpacing || lineSpacing <= 0) return null

  return 1 + lineSpacing * XML_LINE_SPACING_TO_CSS_MULTIPLIER_FACTOR
}

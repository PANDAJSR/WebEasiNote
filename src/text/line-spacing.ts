import { buildFontFamily } from './font-utils'

export const XML_LINE_SPACING_TO_CSS_MULTIPLIER_FACTOR = 1 / 8

export interface FixedLineSpacingRunInfo {
  fontSize?: number
  fontFamily?: string
  text?: string
}

/**
 * WPF `FontFamily.LineSpacing` 实测值（Windows 10 + EasiNote 5.2.4）。
 *
 * 官方文本编辑器计算固定行距时：
 *   RenderLineSpace = FixedLineSpacing - fontSize × 当前行首个最大字号 run 的字体 LineSpacing
 * 而每一行实际占用的行高来自该行字符的字形行高（fontSize × 该字符所用字体的 LineSpacing）。
 * 因此当首 run 是西文字体、正文却回退到中文字体时，行距会比 FixedLineSpacing 多出
 *   fontSize × (中文字体行高比例 - 西文字体行高比例)。
 * 这解释了 PPTX 导入课件中「同样 FixedLineSpacing=68，有的页面 68px、有的 74px」。
 */
const WPF_FONT_LINE_SPACING: Record<string, number> = {
  arial: 1.14990234375,
  'times new roman': 1.14990234375,
  calibri: 1.220703125,
  'microsoft yahei': 1.31982421875,
  'microsoft yahei ui': 1.27001953125,
  'noto sans sc': 1.448,
  simsun: 1.140625,
  '宋体': 1.140625,
  nsimsun: 1.140625,
  '新宋体': 1.140625,
  simhei: 1.140625,
  '黑体': 1.140625,
  kaiti: 1.140625,
  '楷体': 1.140625,
  '仿宋': 1.140625,
  '隶书': 1.140625,
  '微软雅黑': 1.31982421875,
  '微軟正黑體': 1.330078125,
  '等线': 1.0419921875,
  '华文中宋': 1.325,
  '华文新魏': 1.036,
  '华文楷体': 1.301,
  '华文琥珀': 1.033,
  '华文细黑': 1.377,
  '华文行楷': 1.091,
  '霞鹜文楷 gb 屏幕阅读版': 1.31884765625,
  wingdings: 1.10986328125
}

/** 官方 TextEditorFontFallbackStartup 精确映射（仅在字体缺失时生效）。 */
const SEEWO_EXACT_FALLBACK: Record<string, string> = {
  '等线': '微软雅黑',
  '等线 light': '微软雅黑 light',
  '仿宋': '宋体',
  '新宋体': '宋体',
  '楷体': '宋体',
  '微软雅黑': '黑体',
  '隶书': '楷体',
  '幼圆': '黑体',
  '方正舒体': '楷体',
  '方正姚体': '仿宋',
  '华文细黑': '黑体',
  '华文楷体': '楷体',
  '华文宋体': '宋体',
  '华文中宋': '宋体',
  '华文仿宋': '仿宋',
  '华文彩云': '黑体',
  '华文琥珀': '黑体',
  '华文隶书': '楷体',
  '华文行楷': '楷体',
  '华文新魏': '楷体',
  '苹方': '微软雅黑'
}

/**
 * 官方模糊回退映射，按注册顺序做子串匹配（`desiredFontName.Contains(key)`）。
 * 只保留与行高相关的常见项，未命中时官方回退到 Arial。
 */
const SEEWO_FUZZY_FALLBACK: Array<[string, string]> = [
  ['方正喵呜', '黑体'],
  ['方正胖娃', '华文琥珀'],
  ['汉仪润圆', '楷体'],
  ['游圆', '幼圆'],
  ['正圆', '幼圆'],
  ['圆体', '幼圆'],
  ['篆书', '隶书'],
  ['钢笔体', '隶书'],
  ['造字工房尚雅', '宋体'],
  ['大漫漫体', '宋体'],
  ['玄三', '宋体'],
  ['雅宋', '宋体'],
  ['锐宋', '宋体'],
  ['悦宋', '宋体'],
  ['书宋', '宋体'],
  ['大宋', '宋体'],
  ['宋体', '宋体'],
  ['综艺', '宋体'],
  ['明体', '宋体'],
  ['仿宋', '仿宋'],
  ['行书', '楷体'],
  ['造字工房情书', '楷体'],
  ['静蕾简体', '楷体'],
  ['方正龙爪', '楷体'],
  ['方正萤雪', '楷体'],
  ['汉仪昌黎宋刻本', '楷体'],
  ['楷书', '楷体'],
  ['清楷', '楷体'],
  ['秀楷', '楷体'],
  ['柳楷', '楷体'],
  ['劲楷', '楷体'],
  ['楷体', '楷体'],
  ['等线', '微软雅黑'],
  ['兰亭黑', '微软雅黑'],
  ['兰亭纤黑', '微软雅黑 light'],
  ['兰亭超细黑', '微软雅黑 light'],
  ['新青年', '黑体'],
  ['方圆', '黑体'],
  ['悦黑', '微软雅黑'],
  ['正黑', '黑体'],
  ['旗黑', '黑体'],
  ['酷黑', '黑体'],
  ['高端黑', '黑体'],
  ['柔黑', '黑体'],
  ['黑体', '黑体'],
  ['方正非凡体', '方正姚体'],
  ['姚体', '方正姚体'],
  ['楷', '楷体'],
  ['宋', '宋体'],
  ['黑', '黑体'],
  ['圆', '幼圆']
]

const DEFAULT_LATIN_LINE_SPACING = WPF_FONT_LINE_SPACING.arial

/** 字体名字的规范化 key（已安装字体直接命中，带后缀的会去掉括号说明）。 */
function lookupWpfFontKey(name: string): string | undefined {
  const key = name.trim().toLowerCase()
  if (!key) return undefined
  if (WPF_FONT_LINE_SPACING[key] !== undefined) return key
  // "Calibri (正文)" / "Calibri (Body)" 之类带后缀的字体名
  const base = key.replace(/\s*[（(].*[）)]\s*$/, '').trim()
  return WPF_FONT_LINE_SPACING[base] !== undefined ? base : undefined
}

/**
 * 按官方 `FontNameManager.GetFallbackFontName` 的规则，把字体名解析为 WPF 实际
 * 用于渲染、并已测量行高比例的字体 key（已安装字体 → 自身；缺失字体 → 精确/模糊回退）。
 */
function resolveWpfRenderingFontKey(name: string): string | undefined {
  const direct = lookupWpfFontKey(name)
  if (direct !== undefined) return direct

  const exact = SEEWO_EXACT_FALLBACK[name.toLowerCase()]
  if (exact) {
    const resolved = resolveWpfRenderingFontKey(exact)
    if (resolved !== undefined) return resolved
  }

  for (const [needle, target] of SEEWO_FUZZY_FALLBACK) {
    if (!name.includes(needle)) continue
    const resolved = resolveWpfRenderingFontKey(target)
    if (resolved !== undefined) return resolved
  }
  return undefined
}

/**
 * 解析字体在官方 WPF 渲染管线中的最终行高比例（含 EasiNote 的字体回退）。
 */
export function resolveWpfRenderingFontLineSpacing(fontFamily?: string): number {
  const raw = (fontFamily || '').trim()
  if (!raw) return DEFAULT_LATIN_LINE_SPACING
  const name = raw.includes('#') ? raw.slice(raw.lastIndexOf('#') + 1) : raw
  const key = resolveWpfRenderingFontKey(name)
  return key === undefined ? DEFAULT_LATIN_LINE_SPACING : WPF_FONT_LINE_SPACING[key]
}

/**
 * 把 XML 中的 FixedLineSpacing（像素）换算为官方实际行高。
 *
 * 原生希沃课件该字段为 NaN；PPTX 导入课件会把 PPT 的固定行距写入该字段。
 * 官方行高 = FixedLineSpacing + (该行最大字形行高 - 首个最大字号 run 的字体行高)。
 */
export function convertSeewoFixedLineSpacingToPx(
  value: number,
  runs?: FixedLineSpacingRunInfo[]
): number {
  if (!Number.isFinite(value) || value <= 0) return value
  if (!runs || runs.length === 0) return value

  let maxFontSize = 0
  let firstMaxRun: FixedLineSpacingRunInfo | undefined
  for (const run of runs) {
    const size = run.fontSize ?? 0
    if (size > maxFontSize) {
      maxFontSize = size
      firstMaxRun = run
    }
  }
  if (!firstMaxRun || maxFontSize <= 0) return value

  const firstRatio = resolveWpfRenderingFontLineSpacing(firstMaxRun.fontFamily)
  let glyphLineHeight = 0
  for (const run of runs) {
    const size = run.fontSize ?? 0
    if (size <= 0) continue
    if (!run.text || run.text.length === 0) continue
    const ratio = resolveWpfRenderingFontLineSpacing(run.fontFamily)
    glyphLineHeight = Math.max(glyphLineHeight, size * ratio)
  }
  if (glyphLineHeight <= 0) return value
  return value + glyphLineHeight - maxFontSize * firstRatio
}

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

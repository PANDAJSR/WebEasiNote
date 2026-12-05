import { resolveSeewoFallbackFontName } from './font-fallback'
import { SCRIPT_FALLBACK_FONT_FAMILY, ensureScriptFallbackFont } from './script-fallback'

const GENERIC_FAMILIES = new Set([
  'serif',
  'sans-serif',
  'monospace',
  'cursive',
  'fantasy',
  'system-ui'
])

const fontAliasMap: Record<string, string[]> = {
  '微软雅黑': ['Microsoft YaHei', 'MSYH'],
  '苹方-简': ['PingFang SC', 'PingFangSC-Regular'],
  '宋体': ['SimSun', 'STSong', 'Songti SC'],
  '冬青黑体简': ['Hiragino Sans GB', 'HiraginoSansGB-W3'],
  '黑体': ['SimHei', 'STHeiti'],
  '楷体': ['KaiTi', 'STKaiti'],
  '华文楷体': ['STKaiti', 'Kaiti SC'],
  '仿宋': ['FangSong', 'STFangsong'],
  '华文仿宋': ['STFangsong', 'FangSong SC'],
  '微软正黑体': ['Microsoft JhengHei', 'MSJH'],
  '报隶-繁': ['报隶', 'Baoli SC', 'STBaoliSC-Regular', 'STBaoliSC'],
  '幼圆': ['YouYuan', 'Yuanti SC'],
  '隶书': ['LiSu', 'Baoli SC'],
  '华文细黑': ['STXihei', 'Heiti SC Light', 'STHeitiLight'],
  '华文宋体': ['STSong', 'Songti SC'],
  'Arial': ['ArialMT', 'Microsoft YaHei', '微软雅黑', 'PingFang SC', 'Hiragino Sans GB', 'Noto Sans CJK SC'],
  'Times New Roman': ['TimesNewRomanPSMT'],
  'Helvetica': ['Helvetica Neue'],
  'Segoe UI': ['SegoeUI'],
  'Courier New': ['CourierNewPSMT'],
  'Tahoma': [],
  '兰亭黑': ['Microsoft YaHei UI', '微软雅黑 UI', 'MSYHUI'],
  '苹方-繁': ['PingFang TC', 'PingFangTC-Regular'],
  '新細明體': ['PMingLiU', 'Apple LiSung Light'],
  '标楷体': ['DFKai-SB', 'BiauKai'],
  '华文黑体': ['STHeiti', 'Heiti SC'],
  '华文琥珀': ['STHupo', 'Huapo'],
  '华文行楷': ['STXingkai', 'Xingkai SC'],
  '华文新魏': ['STXinwei', 'Xinwei SC'],
  '华文中宋': ['STZhongsong'],
  '方正舒体': ['FZShuTi'],
  '方正姚体': ['FZYaoti'],
  'Georgia': ['Georgia-Italic'],
  'Verdana': ['Verdana-Bold'],
  'Trebuchet MS': ['TrebuchetMS'],
  'Impact': ['ImpactMT'],
  'Comic Sans MS': ['ComicSansMS'],
  'Consolas': ['Consolas-Regular'],
  'Monaco': [],
  'Menlo': ['Menlo-Regular'],
  'Palatino': ['Palatino Linotype', 'Book Antiqua'],
  '苹方-港': ['PingFang HK', 'PingFangHK-Regular'],
  '冬青黑体': ['Hiragino Sans', 'HiraginoSans-W3'],
  '雅兰细黑': ['Microsoft YaHei Light', '微软雅黑 Light', 'MSYH Light'],
  '微软正黑体 UI': ['Microsoft JhengHei UI', 'MSJHUI'],
  '中易宋体': ['SimSun', 'NSimSun', '新宋体'],
  '华文隶书': ['STLiti', 'LiSu SC'],
  '手札体-简': ['Hannotate SC', 'HannotateSC-W5'],
  '魏碑': ['STWeiBei', 'WeiBei SC'],
  '行楷': ['Xingkai SC', '行楷-简', 'STXingkai'],
  '娃娃体-简': ['Wawati SC', 'WawatiSC-Regular'],
  '宋体-繁': ['Songti TC', 'STSongti-TC'],
  '楷体-繁': ['Kaiti TC', 'STKaiti-TC'],
  '雅宋': ['STZhongsong', '华文中宋', 'Zhongsong SC'],
  '细明体': ['MingLiU', 'Apple LiSung Light'],
  '俪宋 Pro': ['LiSong Pro'],
  '俪黑 Pro': ['LiHei Pro'],
  '翩翩体-简': ['HanziPen SC', 'HanziPenSC-W3'],
  '圆体-简': ['Yuanti SC', 'STYuanti-SC'],
  '仿宋_GB2312': ['FangSong_GB2312'],
  'SeewoEnglishHandwriting': [
    'Chalkboard SE',
    'Chalkboard',
    'Segoe Print',
    'Comic Sans MS',
    'Arial'
  ]
}

function quoteFontFamily(name: string): string {
  const escaped = name.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
  return `"${escaped}"`
}

function normalizeFontName(name: string): string {
  return name.trim().toLowerCase()
}

export function resolveFontCandidates(fontFamily?: string): string[] {
  if (!fontFamily) return []

  const primary = fontFamily.trim()
  if (!primary) return []

  const packName = (() => {
    const hashIndex = primary.lastIndexOf('#')
    if (hashIndex === -1 || hashIndex === primary.length - 1) return null
    return primary.slice(hashIndex + 1).trim()
  })()

  const aliasList = [
    ...(fontAliasMap[primary] || []),
    ...(packName ? [packName, ...(fontAliasMap[packName] || [])] : [])
  ]
  return Array.from(new Set([primary, ...aliasList]))
}

export function isGenericFont(name: string): boolean {
  return GENERIC_FAMILIES.has(normalizeFontName(name))
}

export function isFontAvailable(name: string): boolean {
  const fontName = name.trim()
  if (!fontName || isGenericFont(fontName)) return true
  if (typeof document === 'undefined' || !document.fonts?.check) return true

  try {
    return document.fonts.check(`12px ${quoteFontFamily(fontName)}`)
  } catch {
    return true
  }
}

export function isFontFamilyMissing(fontFamily?: string): boolean {
  const candidates = resolveFontCandidates(fontFamily)
  if (candidates.length === 0) return false
  return candidates.every(candidate => !isFontAvailable(candidate))
}

/**
 * 官方字体回退链：缺失字体按 `FontNameManager.GetFallbackFontName` 逐级回退。
 * 浏览器不会套用官方的回退表，会把缺字交给默认 sans-serif，全角标点的字宽因此不同。
 * 这里把官方回退字体显式追加到 font-family 末尾；首选字体存在时浏览器仍用首选。
 */
function officialFallbackNames(fontFamily?: string): string[] {
  const raw = (fontFamily || '').trim()
  if (!raw) return []
  let current = raw.includes('#') ? raw.slice(raw.lastIndexOf('#') + 1).trim() : raw
  if (!current) return []

  const names: string[] = []
  const seen = new Set<string>([normalizeFontName(current)])
  for (let depth = 0; depth < 6; depth += 1) {
    const next = resolveSeewoFallbackFontName(current)
    if (!next) break
    const key = normalizeFontName(next)
    if (seen.has(key)) break
    seen.add(key)
    names.push(next)
    current = next
  }
  return names
}

/**
 * 构建字体族字符串，优先使用文件字体，其次尝试常见别名，再按官方回退表追加回退字体，
 * 最后回退到通用 sans-serif
 */
export function buildFontFamily(fontFamily?: string): string | undefined {
  const candidates = resolveFontCandidates(fontFamily)
  if (candidates.length === 0) return undefined
  const fallbackFamilies = officialFallbackNames(fontFamily).flatMap(name => [
    name,
    ...(fontAliasMap[name] || [])
  ])
  // 官方 WPF 对「首选字体缺字」的阿拉伯文/希伯来文走全局界面字体，实测与 Tahoma
  // 前进宽度完全一致（B08 第 6 页 RTL 行 16px 官方 579px = Tahoma 579px）。浏览器
  // 默认落到 sans-serif→Arial，字宽偏窄且字形不同。这里用一个限定 unicode-range 的
  // @font-face 把 RTL 文字映射到 Tahoma，其它字符（如下标数字）仍走原来的回退。
  ensureScriptFallbackFont()
  const families = [...candidates, ...fallbackFamilies, SCRIPT_FALLBACK_FONT_FAMILY, 'sans-serif']
  const uniqueFamilies = Array.from(new Set(families))

  return uniqueFamilies
    .map(name => (GENERIC_FAMILIES.has(name) ? name : quoteFontFamily(name)))
    .join(', ')
}

/**
 * 解析「实际会用于排版」的字体名：取第一个本机可用的候选字体；全部缺失时按官方
 * 回退链继续找。用于判断官方在该字体上会走真实粗体还是合成粗体。
 */
export function resolveEffectiveFontName(fontFamily?: string): string {
  const candidates = resolveFontCandidates(fontFamily)
  for (const candidate of candidates) {
    if (isFontAvailable(candidate)) return normalizeFontName(candidate)
  }
  for (const fallback of officialFallbackNames(fontFamily)) {
    for (const candidate of resolveFontCandidates(fallback)) {
      if (isFontAvailable(candidate)) return normalizeFontName(candidate)
    }
  }
  return normalizeFontName(candidates[0] || '')
}

/**
 * 官方用 WPF 渲染粗体：字体没有真实粗体字面时会做「合成粗体」，并把每个字形的
 * 前进宽度增加约 1.95%。Chromium 对 SimHei/KaiTi 等字体只把笔画加粗、前进宽度
 * 保持不变，于是换行位置和整行宽度会比官方窄约 2%（`1 邓稼先` 的黑体/楷体正文）。
 * 这里对官方会做合成粗体的字体补一个等量字距，让前进宽度与官方一致。
 *
 * 注意不能直接从 `buildFontFamily` 结果判断：例如「微软雅黑」的官方回退链里也有
 * 「黑体」，要按实际可用字体判断，否则会给有真实粗体的微软雅黑误补字距。
 */
const SYNTHETIC_BOLD_FAMILIES = new Set([
  '黑体', 'simhei',
  '楷体', 'kaiti',
  '仿宋', 'fangsong',
  '隶书', 'lisu',
  '幼圆', 'youyuan',
  '华文楷体', 'stkaiti', '华文宋体', 'stsong', '华文细黑', 'stxihei',
  '华文琥珀', 'sthupo', '华文行楷', 'stxingkai', '华文新魏', 'stxinwei',
  '华文中宋', 'stzhongsong', '华文隶书', 'stliti', '华文彩云', 'stcaiyun',
  '方正舒体', 'fzshuti', '方正姚体', 'fzyaoti', '标楷体', 'dfkai-sb'
])
const SYNTHETIC_BOLD_ADVANCE_RATIO = 0.0195

function isBoldWeight(fontWeight?: string): boolean {
  if (!fontWeight) return false
  const value = fontWeight.trim().toLowerCase()
  if (value === 'bold' || value === 'bolder') return true
  const numeric = Number(value)
  return Number.isFinite(numeric) && numeric >= 600
}

/**
 * 返回为匹配官方合成粗体前进宽度所需的额外字距（px）。不需要修正时返回 undefined。
 */
export function getSyntheticBoldLetterSpacingPx(
  fontFamily: string | undefined,
  fontWeight: string | undefined,
  fontSizePx: number
): number | undefined {
  if (!isBoldWeight(fontWeight)) return undefined
  if (!SYNTHETIC_BOLD_FAMILIES.has(resolveEffectiveFontName(fontFamily))) return undefined
  return SYNTHETIC_BOLD_ADVANCE_RATIO * fontSizePx
}

/**
 * 希沃导出的 FontSize 在 Web 端并不直接等价于 CSS 像素。
 * 不同平台字体回退链会带来字面尺寸差异，这里使用经验系数做统一校准。
 */
const SEEWO_FONT_SIZE_RATIO = 1

export function convertSeewoFontSizeToCssPx(fontSizePt: number): number {
  return fontSizePt * SEEWO_FONT_SIZE_RATIO
}

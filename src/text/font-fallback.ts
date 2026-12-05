/**
 * 官方 EasiNote `FontNameManager.GetFallbackFontName` 的字体回退表。
 *
 * 字体缺失时官方先查精确表，再按注册顺序做子串匹配（`desiredFontName.Contains(key)`）。
 * 这里只保留语料中出现过的项；未命中时官方回退到 Arial。
 *
 * 该表同时用于：
 * - 行高换算（`line-spacing.ts`）：按官方实际渲染字体取 WPF LineSpacing；
 * - 字体族生成（`font-utils.ts`）：把官方回退字体追加到 CSS font-family 链，
 *   让浏览器也用同一个字体渲染字形（尤其是全角标点的字宽）。
 */
export const SEEWO_EXACT_FALLBACK: Record<string, string> = {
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
 * 顺序不可调整：先匹配更具体的字体名，再落到通用字体。
 */
export const SEEWO_FUZZY_FALLBACK: Array<[string, string]> = [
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

function normalizeFontNameForFallback(name: string): string {
  const trimmed = name.trim()
  if (!trimmed) return ''
  // "Calibri (正文)" 之类带后缀的字体名，回退判断时只看基础名
  return trimmed.replace(/\s*[（(].*[）)]\s*$/, '').trim()
}

/**
 * 返回官方在该字体缺失时使用的回退字体名（不含递归）。
 * 未命中任何规则时返回 undefined（官方此时使用 Arial）。
 */
export function resolveSeewoFallbackFontName(name?: string): string | undefined {
  const raw = (name || '').trim()
  if (!raw) return undefined
  const base = normalizeFontNameForFallback(raw)
  if (!base) return undefined

  const exact = SEEWO_EXACT_FALLBACK[base.toLowerCase()]
  if (exact) return exact

  for (const [needle, target] of SEEWO_FUZZY_FALLBACK) {
    if (base.includes(needle)) return target
  }
  return undefined
}

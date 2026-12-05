import type { ReactNode } from 'react'
import { EMOJI_FONT_DATA_URL, EMOJI_FONT_FAMILY } from './emoji-font'

/**
 * 官方 WPF 文本栈把 emoji 画成单色线稿字形：👍 空心轮廓、❤ 空心、ZWJ 家庭序列
 * 被拆成多个独立人物、国旗是「外框 + 字母」。Chromium 默认使用 Segoe UI Emoji
 * 的彩色 COLR 字形，差异很大。这里内嵌一份剥离了 COLR/CPAL 的 Segoe UI Emoji
 * 子集（只保留 glyf 轮廓），既保持官方字形又去掉彩色层；缺字时回退到系统字体。
 * 生成方式与限制见 enbx_docs/12-Emoji 单色字体.md。
 */
export { EMOJI_FONT_FAMILY }

// 用 @font-face 而非 FontFace API：font-display:block 会在字体解码完成前阻止
// 使用回退字形绘制，避免首帧闪出彩色/错误 emoji。data URL 兼容 Electron file://。
let emojiFontReady = false
export function ensureEmojiFont(): void {
  if (emojiFontReady || typeof document === 'undefined') return
  emojiFontReady = true
  const style = document.createElement('style')
  style.textContent =
    '@font-face{font-family:"WebEasiNote Emoji Mono";' +
    `src:url(${EMOJI_FONT_DATA_URL}) format("woff2");` +
    'font-style:normal;font-weight:400;font-display:block;}'
  document.head.appendChild(style)
}

const EMOJI_CHAR = '[\\u{1F000}-\\u{1FAFF}\\u{2600}-\\u{27BF}\\u{2B00}-\\u{2BFF}]'
// 覆盖：单个 emoji（含 VS15/VS16）、ZWJ 组合、区域指示符国旗、键帽序列。
const EMOJI_SEQUENCE = new RegExp(
  `[\\u{1F1E6}-\\u{1F1FF}]{2}|[#*0-9]\\uFE0F?\\u20E3|${EMOJI_CHAR}(?:\\uFE0F|\\uFE0E)?(?:\\u200D${EMOJI_CHAR}(?:\\uFE0F|\\uFE0E)?)*`,
  'gu'
)
const FLAG_SEQUENCE = new RegExp('^[\\u{1F1E6}-\\u{1F1FF}]{2}$', 'u')

/**
 * 官方把区域指示符国旗画成「一个 8×12px 的空心矩形 + 两个国家代码字母」。
 * 内嵌字体本身只有字母、没有矩形框，这里补一个与字母同色的描边框，位置与
 * DirectWrite 一致（框底对齐基线，顶部比 x-height 高约 4px）。
 */
function FlagBox() {
  return (
    <span
      aria-hidden
      style={{
        display: 'inline-block',
        width: '0.5em',
        height: '0.75em',
        border: '1px solid currentColor',
        boxSizing: 'border-box',
        marginRight: '0.125em',
        verticalAlign: 'baseline'
      }}
    />
  )
}

/** 把文本按 emoji / 非 emoji 切片，emoji 片段套用官方单色字体。 */
export function renderEmojiText(text: string): ReactNode[] {
  ensureEmojiFont()
  const nodes: ReactNode[] = []
  let last = 0
  for (const match of text.matchAll(EMOJI_SEQUENCE)) {
    const index = match.index ?? 0
    if (index > last) nodes.push(text.slice(last, index))
    const isFlag = FLAG_SEQUENCE.test(match[0])
    nodes.push(
      <span key={`emoji-${index}`} style={{ fontFamily: EMOJI_FONT_FAMILY }}>
        {isFlag && <FlagBox />}
        {match[0].replace(/\uFE0F/gu, '')}
      </span>
    )
    last = index + match[0].length
  }
  if (last < text.length) nodes.push(text.slice(last))
  return nodes
}

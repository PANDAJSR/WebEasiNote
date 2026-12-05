/**
 * 官方 WPF 在首选字体缺字时，阿拉伯文 / 希伯来文等非 CJK 脚本会走全局界面字体
 * （实测前进宽度与 Tahoma 完全一致；16px RTL 行官方 579px = Tahoma 579px）。
 * Chromium 的 sans-serif 在这些脚本上落到 Arial，字宽偏窄、字形也不同。
 *
 * 这里用限定 `unicode-range` 的 @font-face 把「只有 RTL 脚本字符」映射到
 * Tahoma：范围之外的字符（例如下标数字 U+2082）不会被该字体接管，仍按原回退
 * 链走 sans-serif，从而避免全局替换字体带来的副作用。
 */
/** 不带引号，交给 `buildFontFamily` 统一加引号。 */
export const SCRIPT_FALLBACK_FONT_FAMILY = 'WebEasiNote Script Fallback'

let injected = false

export function ensureScriptFallbackFont(): void {
  if (injected || typeof document === 'undefined') return
  injected = true
  const style = document.createElement('style')
  style.textContent =
    '@font-face{font-family:"WebEasiNote Script Fallback";' +
    'src:local("Tahoma"),local("Segoe UI");' +
    // 希伯来文、阿拉伯文（含补充区与表现形式）
    'unicode-range:U+0590-05FF,U+FB1D-FB4F,U+0600-06FF,U+0750-077F,' +
    'U+08A0-08FF,U+FB50-FDFF,U+FE70-FEFF;' +
    'font-style:normal;font-weight:400;}'
  document.head.appendChild(style)
}

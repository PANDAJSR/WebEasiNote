import type { CSSProperties } from 'react'

export const COMPETITION_FONT = '"Microsoft YaHei", "Microsoft YaHei UI", sans-serif'
export const COMPETITION_TEXT = '#8C5233'
export const COMPETITION_GAME_TEXT = '#FBFFEE'

/** 官方 `StringLengthToIntConverter`：按字节长度切换 64/48/40/32 号字。 */
export function titleFontSize(text: string) {
  let bytes = 0
  for (const char of text) bytes += char.charCodeAt(0) > 0x7f ? 2 : 1
  if (bytes <= 18) return 64
  if (bytes <= 24) return 48
  if (bytes <= 28) return 40
  return 32
}

export const competitionStyles: Record<string, CSSProperties> = {
  panel: { position: 'absolute', inset: 0, color: COMPETITION_TEXT, pointerEvents: 'none',
    overflow: 'hidden', fontFamily: COMPETITION_FONT, userSelect: 'none' },
  stage: { position: 'absolute', inset: 0 },
  pair: { position: 'absolute', top: 0, bottom: 0, overflow: 'hidden' },
  overlay: { position: 'absolute', inset: 0, zIndex: 10, background: '#00000080', display: 'flex',
    alignItems: 'center', justifyContent: 'center', pointerEvents: 'auto' },
  button: { border: 0, padding: 0, background: 'transparent', cursor: 'pointer', pointerEvents: 'auto' }
}

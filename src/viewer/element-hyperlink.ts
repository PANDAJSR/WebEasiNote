/**
 * 官方元素 `Hyperlink` 在真实课件里常见三种形式：
 * - `swaction://SlideJump?SlideId=<guid>` / `slideId=<guid>`：跳到指定页面
 * - `swaction://Http?url=<encoded>`：打开网页
 * - 直接的 `http(s)://...`：打开网页
 *
 * 其他 `swaction://` / `view://` 链接由各自控件处理；这里只返回播放器可执行的导航。
 */
export type ElementHyperlink =
  | { type: 'slide'; slideId: string }
  | { type: 'url'; url: string }

function decode(value: string) {
  try { return decodeURIComponent(value.replace(/\+/g, ' ')) } catch { return value }
}

function queryValue(query: string, name: string) {
  for (const part of query.split('&')) {
    const equal = part.indexOf('=')
    if (equal < 0) continue
    if (part.slice(0, equal).toLowerCase() === name) return decode(part.slice(equal + 1))
  }
  return undefined
}

/** 幻灯片 ID 可能是带花括号/短横线的 GUID，也可能大小写不同。 */
export function normalizeSlideId(value: string) {
  return value.trim().replace(/^\{|\}$/g, '').replace(/-/g, '').toLowerCase()
}

export function parseElementHyperlink(uri: string | undefined | null): ElementHyperlink | null {
  const value = uri?.trim()
  if (!value) return null
  if (/^swaction:\/\/slidejump\?/i.test(value)) {
    const slideId = queryValue(value.slice(value.indexOf('?') + 1), 'slideid')?.trim()
    return slideId ? { type: 'slide', slideId } : null
  }
  if (/^swaction:\/\/http\?/i.test(value)) {
    const url = queryValue(value.slice(value.indexOf('?') + 1), 'url')?.trim()
    return url && /^https?:\/\//i.test(url) ? { type: 'url', url } : null
  }
  if (/^https?:\/\//i.test(value)) return { type: 'url', url: value }
  return null
}

export function elementHyperlinkLabel(hyperlink: ElementHyperlink) {
  return hyperlink.type === 'slide' ? '跳转页面' : '打开链接'
}

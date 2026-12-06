import type { SlideIssue } from '../types'
import { KNOWN_PARAMETERS } from './slide-elements-known-parameters'
import { getDirectChildElement, getDirectChildText } from './xml-utils'
import { isKnownPictureFrameType } from './picture-frame-types'

export function previewValue(node: Element): string {
  // 诊断只取短预览，避免为几万节点的几何扩展拼接完整 textContent。
  const walker = node.ownerDocument.createTreeWalker(node, 4)
  let text = ''
  let child = walker.nextNode()
  while (child && text.length <= 80) {
    const part = child.nodeValue || ''
    text += (text ? part : part.trimStart()).slice(0, 81 - text.length)
    child = walker.nextNode()
  }
  text = text.trim()
  return text.length <= 80 ? text : `${text.slice(0, 80)}...`
}

/** 默认值/纯元数据不参与渲染，不把每个元素都刷成兼容性问题。 */
function ignorableParameter(child: Element) {
  if (['IsLocked', 'CanClone', 'SaveInfoMetadata', 'ShowRotateOrigin'].includes(child.tagName)) return true
  const value = child.textContent?.trim().toLowerCase()
  if (child.tagName === 'HasMask' && value === 'false') return true
  if (child.tagName === 'RotateOrigin' && value === '0.5,0.5') return true
  return false
}

export function collectUnknownParameters(node: Element, elementType: string, slideId: string,
  elementId: string, issues: SlideIssue[]) {
  const knownParams = KNOWN_PARAMETERS[elementType]
  Array.from(node.children).forEach(child => {
    if (knownParams.has(child.tagName) || ignorableParameter(child)) return
    issues.push({ kind: 'unknown-parameter', slideId, elementType, elementId,
      name: child.tagName, value: previewValue(child) })
  })
  if (elementType === 'Picture') collectPictureStyleIssues(node, slideId, elementId, issues)
}

/** 已支持的 Style 不再误报；未知相框/特效仍明确保留诊断。 */
function collectPictureStyleIssues(node: Element, slideId: string, elementId: string, issues: SlideIssue[]) {
  const style = getDirectChildElement(node, 'Style')
  if (!style) return
  const report = (name: string, value: string) => issues.push({ kind: 'unknown-parameter',
    slideId, elementId, elementType: 'Picture', name, value })
  const frame = getDirectChildElement(style, 'PictureRahmenStyle')
  const type = frame && getDirectChildText(frame, 'RahmenStyle')
  if (type && !isKnownPictureFrameType(type)) {
    report('Style/PictureRahmenStyle/RahmenStyle', type)
  }
  const effects = getDirectChildElement(style, 'Effects')
  for (const effect of Array.from(effects?.children || [])) {
    if (!['DropShadow', 'PerspectiveShadow', 'Reflection', 'Glow'].includes(effect.tagName)) {
      report(`Style/Effects/${effect.tagName}`, previewValue(effect))
    }
  }
}

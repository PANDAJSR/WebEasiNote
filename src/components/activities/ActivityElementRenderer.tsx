import type { ActivityElement } from '../../types'
import { brushToCss } from '../../enbx/brushes'
import { ElementRenderer } from '../slide-renderer/ElementRenderer'
import { TextElementRenderer } from '../slide-renderer/TextElementRenderer'
import { activityStyles as styles } from './styles'

export function ActivityElementRenderer({ element, scale, resourceMap, slideIndex, currentIndex, isEditMode }: {
  element: ActivityElement; scale: number; resourceMap: Record<string, string>
  slideIndex: number; currentIndex: number; isEditMode: boolean
}) {
  const background = element.background?.type !== 'image' ? brushToCss(element.background) : undefined
  const stroke = element.stroke && brushToCss(element.stroke)
  const image = element.background?.type === 'image' ? resourceMap[element.background.sourceId] : undefined
  // 绝对定位子元素以 padding box 为原点，而官方子元素坐标以活动框外沿为原点；
  // 活动框带描边时这里要扣掉一圈边框宽度，否则文字会整体右/下移一个描边宽度。
  const borderInset = element.strokeThickness > 0 ? element.strokeThickness : 0
  return <div style={{ ...styles.frame, left: element.x * scale, top: element.y * scale,
    width: element.width * scale, height: element.height * scale, transform: `rotate(${element.rotation}deg)`,
    background,
    border: element.strokeThickness > 0 ? `${element.strokeThickness * scale}px solid ${stroke || 'transparent'}` : undefined,
    borderRadius: element.roundRadius * scale }}>
    {image && <img src={image} alt='' draggable={false} style={{ ...styles.image,
      objectFit: element.background?.type === 'image' && element.background.stretch === 'Uniform' ? 'contain' : 'fill',
      opacity: element.background?.opacity ?? 1, borderRadius: 'inherit' }} />}
    {!element.contents.length && element.text && (() => {
      // 官方按元素宽度水平居中文本块；部分活动项保存的 text.x 并不对称
      // （例如 B06 第 4 页右侧 330 宽项 text.x=15、text.width=310），直接使用会整体右移。
      const textWidth = element.text.width ?? element.width
      const x = (element.width - textWidth) / 2 - borderInset
      return <TextElementRenderer scale={scale}
        element={borderInset || x !== element.text.x ? { ...element.text, x, y: element.text.y - borderInset } : element.text} />
    })()}
    {element.contents.slice(0, 1).map(content => {
      // 官方旧 Contents 只取首个元素，重置其坐标并逐轴限制到活动框尺寸。
      const width = Math.min(content.width, element.width)
      const height = Math.min(content.height, element.height)
      const text = element.text
      const x = (text?.x ?? 0) + ((text?.width ?? element.width) - width) / 2
      const y = (text?.y ?? 0) + (text?.verticalTextAlignment === 'Top' ? 0
        : text?.verticalTextAlignment === 'Bottom' ? element.height - height : (element.height - height) / 2)
      return <ElementRenderer key={content.id} element={{ ...content, x, y, width, height }} scale={scale}
        resourceMap={resourceMap} slideIndex={slideIndex} currentIndex={currentIndex} isEditMode={isEditMode} />
    })}
  </div>
}

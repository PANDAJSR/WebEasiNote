import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import type { MathFormulaElement } from '../types'

interface MathFormulaRendererProps {
  element: MathFormulaElement
  scale: number
}

export function MathFormulaRenderer({ element, scale }: MathFormulaRendererProps) {
  // 官方客户端的公式字号固定（约 62px），元素宽高是排版后的自然包围盒，
  // 所以不能按元素尺寸推算字号，否则两行的分段函数会被整体缩小。
  const baseFontSize = 62 * scale
  const contentRef = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState(1)

  useLayoutEffect(() => {
    const content = contentRef.current
    if (!content) return
    let disposed = false
    const measure = () => {
      if (disposed) return
      // 使用未变换的布局尺寸，避免缩放后的测量反馈造成反复缩放。
      const width = content.offsetWidth
      const height = content.offsetHeight
      if (width > 0 && height > 0) {
        // 只缩小不放大：元素框通常比公式本身大一圈（官方留白），放大反而失真。
        setFit(Math.min(1, element.width * scale / (width + 1), element.height * scale / (height + 1)))
      }
    }
    measure()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(content)
    void document.fonts?.ready.then(measure)
    return () => { disposed = true; observer?.disconnect() }
  }, [element.mathML, element.fallbackText, element.width, element.height, scale])

  const containerStyle: CSSProperties = {
    position: 'absolute',
    left: element.x * scale,
    top: element.y * scale,
    width: element.width * scale,
    height: element.height * scale,
    transform: element.rotation ? `rotate(${element.rotation}deg)` : undefined,
    transformOrigin: 'center center',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'flex-start',
    color: element.color,
    fontSize: baseFontSize,
    fontFamily: '"Cambria Math", "STIX Two Math", math, serif',
    lineHeight: 1.2,
    overflow: 'visible',
    pointerEvents: 'none'
  }

  if (!element.mathML) {
    return (
      <div style={containerStyle}>
        <span>{element.fallbackText || '数学公式'}</span>
      </div>
    )
  }

  return (
    <div style={containerStyle}>
      <div
        ref={contentRef}
        style={{
          flexShrink: 0,
          width: 'max-content',
          whiteSpace: 'nowrap',
          // 官方公式框的墨迹略低于几何中心（基线定位），约 5% 内容高度。
          transform: `translateY(5%) scale(${fit})`,
          transformOrigin: 'center center',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center'
        }}
        dangerouslySetInnerHTML={{ __html: element.mathML }}
      />
    </div>
  )
}

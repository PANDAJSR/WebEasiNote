import type { ShapeElement } from '../enbx/shapes'
import { getShapeGeometry } from '../rendering/shapeGeometry'
import { extractPathAnchors } from '../enbx/path-utils'
import { bezierArrowReferences } from '../enbx/bezier-path-bounds'
import { isTransparentPaint } from '../enbx/seewo-path'
import { arrowHeight, arrowWidth, buildArrowHeadPath, dashArrayToCss } from '../rendering/shape-stroke'
import { ShapeInlineText } from './shape-renderer/ShapeInlineText'

interface ShapeRendererProps {
  element: ShapeElement
  scale: number
  resourceMap?: Record<string, string>
}

/**
 * 官方只在「线」类 ShapeType 上绘制箭头：
 * Cvte.Paint.Features.Elements.Shapes.LineShape / FreeLineShape（ShapesFactory 映射）
 * 其余（含 Custom_PPTX_* / 自定义路径被当作 ShapeFromStream 的图形）不会绘制箭头。
 */
const ARROW_CAPABLE_GEOMETRY_TYPES = new Set([
  'line',
  'dashline',
  'freeline',
  'linearrowend',
  'linearrowstartend'
])

export function ShapeRenderer({ element, scale, resourceMap }: ShapeRendererProps) {
  const { x, y, rotation = 0, opacity = 1, backgroundColor, backgroundBrush, path, borderWidth, borderColor, shadow, reflection } = element
  const hasShapePaths = Boolean(element.shapePaths && element.shapePaths.length > 0)
  const { renderWidth, renderHeight, pathScaleX, pathScaleY, pathTranslateX, pathTranslateY, resolvedFillRule, isFilled: shapeFilled } = getShapeGeometry(element)

  const strokeVisible = Boolean(borderWidth && borderWidth > 0 && borderColor && borderColor !== 'transparent')
  const strokeWidthPx = strokeVisible ? (borderWidth as number) * scale : 0
  const strokeDashArrayCss = strokeVisible
    ? dashArrayToCss(element.strokeDashes || [], borderWidth as number, scale)
    : undefined

  // 箭头：官方 GetArrowPoints 生成 V 形开放折线（以描边色描边，不填充）
  const arrowGeometries: string[] = []
  const wantsArrow = Boolean(element.arrowStart || element.arrowEnd)
    && ARROW_CAPABLE_GEOMETRY_TYPES.has((element.geometryType || '').trim().toLowerCase())
  if (strokeVisible && wantsArrow) {
    const anchors = extractPathAnchors(path)
    if (anchors.length >= 2) {
      const first = anchors[0]
      const last = anchors[anchors.length - 1]
      const toLocal = (p: { x: number; y: number }) => ({
        x: p.x * pathScaleX + pathTranslateX,
        y: p.y * pathScaleY + pathTranslateY
      })
      const lastLocal = toLocal(last)
      const firstLocal = toLocal(first)
      const references = element.geometryType.toLowerCase() === 'freeline' ? bezierArrowReferences(path) : undefined
      // 官方 LineShape 使用首末两点（弦）确定朝向
      if (element.arrowEnd) {
        arrowGeometries.push(buildArrowHeadPath(lastLocal, references ? toLocal(references.end) : firstLocal, borderWidth as number))
      }
      if (element.arrowStart) {
        arrowGeometries.push(buildArrowHeadPath(firstLocal, references ? toLocal(references.start) : lastLocal, borderWidth as number))
      }
    }
  }
  const arrowPad = arrowGeometries.length > 0
    ? Math.max(arrowWidth(borderWidth as number), arrowHeight(borderWidth as number))
    : 0
  const arrowDashArrayCss = (() => {
    if (arrowGeometries.length === 0) return undefined
    const dashes = element.arrowDashes || []
    if (dashes.length === 0) return undefined
    return dashes.map(d => (d * (borderWidth as number)).toFixed(2)).join(' ')
  })()

  const strokePadding = Math.max(
    borderWidth && borderWidth > 0 ? borderWidth / 2 + 1 : 0,
    arrowPad
  )

  const shadowOffsetX = shadow ? shadow.offset * Math.cos((shadow.angle * Math.PI) / 180) : 0
  const shadowOffsetY = shadow ? shadow.offset * Math.sin((shadow.angle * Math.PI) / 180) : 0
  const shadowBlur = shadow ? shadow.blurRadius : 0

  const getShadowColor = () => {
    if (!shadow) return undefined
    const color = shadow.color
    const opacity = shadow.opacity
    if (color.startsWith('rgba(')) {
      const match = color.match(/rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)/)
      if (match) {
        return `rgba(${match[1]}, ${match[2]}, ${match[3]}, ${(parseFloat(match[4]) * opacity).toFixed(2)})`
      }
    }
    if (color.startsWith('#')) {
      const r = parseInt(color.substr(1, 2), 16)
      const g = parseInt(color.substr(3, 2), 16)
      const b = parseInt(color.substr(5, 2), 16)
      return `rgba(${r}, ${g}, ${b}, ${opacity.toFixed(2)})`
    }
    return color
  }

  const shadowPadding = shadow
    ? Math.max(Math.abs(shadowOffsetX) + shadowBlur, Math.abs(shadowOffsetY) + shadowBlur)
    : 0
  // 取整让 SVG 视口原点落在整数像素上。否则 borderWidth/2+1 产生 .5 偏移，
  // Chromium 会把 SVG 图层吸附到整像素，导致 1px 描边整体落到填充外侧那一格，
  // 而官方 WPF 是描边居中（内外各半像素）。取整后边缘抗锯齿与官方一致。
  const visualPadding = Math.ceil(shadowPadding + strokePadding)

  const hasReflection = !!reflection
  const reflectionOffset = hasReflection ? reflection.offsetY * scale : 0
  const reflectionOpacity = hasReflection ? reflection.opacity : 0
  const gradientStart = hasReflection ? reflection.gradientStart : 0
  const gradientEnd = hasReflection ? reflection.gradientEnd : 1

  const mainWidth = (renderWidth + visualPadding * 2) * scale
  const mainHeight = (renderHeight + visualPadding * 2) * scale

  // 使用 XML 渐变区间控制倒影长度，支持短/中/长差异
  const reflectionLengthRatio = hasReflection
    ? Math.max(0.05, Math.min(1, gradientEnd - gradientStart))
    : 0
  const reflectionVisibleHeight = mainHeight * reflectionLengthRatio
  const reflectionSourceOffset = Math.max(0, mainHeight - reflectionVisibleHeight)
  
  // 遮罩：保留接近正文的一侧更清晰，向下逐渐淡出
  const maskImage = hasReflection
    ? `linear-gradient(to top, rgba(0,0,0,1) ${Math.max(0, gradientStart * 100).toFixed(0)}%, rgba(0,0,0,0) ${Math.max(1, gradientEnd * 100).toFixed(0)}%)`
    : undefined

  const hasGradientBrush = backgroundBrush?.type === 'linear' || backgroundBrush?.type === 'radial'
  const fillGradientId = hasGradientBrush ? `bg-grad-${element.id}` : undefined
  const imageBrush = backgroundBrush?.type === 'image' ? backgroundBrush : undefined
  const imageBrushUrl = imageBrush ? resourceMap?.[imageBrush.sourceId] : undefined
  const imageClipId = imageBrushUrl ? `bg-img-clip-${element.id}` : undefined
  // 官方 ImageBrush 的 Viewport 是相对形状包围盒的填充矩形（Viewbox 在语料中均为整图）。
  // 形状背景图不能仅当作 CSS 背景：它必须被形状路径裁切，故用 SVG <image> + clipPath。
  const imageViewport = imageBrush?.viewport
  const viewportRelative = imageBrush?.viewportUnits !== 'Absolute'
  const imageRect = imageViewport
    ? {
        x: viewportRelative ? imageViewport.x * renderWidth : imageViewport.x,
        y: viewportRelative ? imageViewport.y * renderHeight : imageViewport.y,
        width: viewportRelative ? imageViewport.width * renderWidth : imageViewport.width,
        height: viewportRelative ? imageViewport.height * renderHeight : imageViewport.height
      }
    : { x: 0, y: 0, width: renderWidth, height: renderHeight }
  const hasImageFill = Boolean(
    imageBrushUrl &&
      (shapeFilled || element.shapePaths?.some(sp => sp.isFilled))
  )
  const imageClipPaths = hasImageFill
    ? hasShapePaths
      ? element.shapePaths!.filter(sp => sp.isFilled).map(sp => sp.path)
      : shapeFilled
        ? [path]
        : []
    : []
  const resolvedFill = fillGradientId ? `url(#${fillGradientId})` : backgroundColor
  const flipTransform = `${element.flipHorizontal ? 'scaleX(-1) ' : ''}${element.flipVertical ? 'scaleY(-1) ' : ''}`

  const renderShapeSvg = () => (
    <svg
      width={mainWidth}
      height={mainHeight}
      viewBox={`0 0 ${renderWidth + visualPadding * 2} ${renderHeight + visualPadding * 2}`}
      style={{
        display: 'block',
        overflow: 'visible',
        transform: flipTransform ? flipTransform : undefined,
        transformOrigin: 'center center'
      }}
    >
      {(hasGradientBrush || hasImageFill) && (
        <defs>
          {backgroundBrush?.type === 'linear' && (
            <linearGradient
              id={fillGradientId}
              x1={`${backgroundBrush.startPoint.x * 100}%`}
              y1={`${backgroundBrush.startPoint.y * 100}%`}
              x2={`${backgroundBrush.endPoint.x * 100}%`}
              y2={`${backgroundBrush.endPoint.y * 100}%`}
            >
              {backgroundBrush.stops.map((s, idx) => (
                <stop key={idx} offset={`${(s.offset * 100).toFixed(1)}%`} stopColor={s.color} />
              ))}
            </linearGradient>
          )}
          {backgroundBrush?.type === 'radial' && (
            <radialGradient
              id={fillGradientId}
              cx={`${backgroundBrush.center.x * 100}%`}
              cy={`${backgroundBrush.center.y * 100}%`}
              r={`${backgroundBrush.radiusX * 100}%`}
            >
              {backgroundBrush.stops.map((s, idx) => (
                <stop key={idx} offset={`${(s.offset * 100).toFixed(1)}%`} stopColor={s.color} />
              ))}
            </radialGradient>
          )}
          {hasImageFill && imageClipId && (
            <clipPath id={imageClipId}>
              {imageClipPaths.map((d, idx) => (
                <path key={idx} d={d} fillRule={resolvedFillRule} />
              ))}
            </clipPath>
          )}
        </defs>
      )}
      <g transform={`translate(${visualPadding + pathTranslateX} ${visualPadding + pathTranslateY}) scale(${pathScaleX} ${pathScaleY})`}>
        {hasImageFill && imageBrushUrl && imageClipId && (
          <image
            href={imageBrushUrl}
            x={imageRect.x}
            y={imageRect.y}
            width={imageRect.width}
            height={imageRect.height}
            preserveAspectRatio='none'
            clipPath={`url(#${imageClipId})`}
            opacity={imageBrush?.opacity ?? 1}
          />
        )}        {hasShapePaths ? (
          element.shapePaths!.map((sp, spIdx) => {
            const isFilled = sp.isFilled && (!isTransparentPaint(resolvedFill)
              || (element.geometryType.toLowerCase() === 'smilingface' && sp.fill !== undefined))
            const isStroke = sp.isStroke && strokeVisible
            if (!isFilled && !isStroke) return null
            return (
              <path
                key={spIdx}
                d={sp.path}
                fill={isFilled ? sp.fill || resolvedFill : 'none'}
                fillRule={sp.fillRule || resolvedFillRule}
                stroke={isStroke ? borderColor : 'none'}
                strokeWidth={isStroke ? strokeWidthPx : 0}
                strokeDasharray={strokeDashArrayCss}
                strokeLinecap={element.strokeLineCap}
                strokeLinejoin={element.strokeLineJoin}
                vectorEffect='non-scaling-stroke'
              />
            )
          })
        ) : (
          <path
            d={path}
            fill={shapeFilled ? resolvedFill : 'none'}
            fillRule={resolvedFillRule}
            stroke={strokeVisible ? borderColor : 'none'}
            strokeWidth={strokeWidthPx}
            strokeDasharray={strokeDashArrayCss}
            strokeLinecap={element.strokeLineCap}
            strokeLinejoin={element.strokeLineJoin}
            vectorEffect='non-scaling-stroke'
          />
        )}
      </g>
      {arrowGeometries.length > 0 && (
        <g transform={`translate(${visualPadding} ${visualPadding})`}>
          {arrowGeometries.map((d, idx) => (
            <path
              key={`arrow-${idx}`}
              d={d}
              fill='none'
              stroke={borderColor}
              strokeWidth={borderWidth}
              strokeLinejoin={element.arrowLineJoin || 'miter'}
              strokeLinecap={element.strokeLineCap}
              strokeDasharray={arrowDashArrayCss}
            />
          ))}
        </g>
      )}
    </svg>
  )

  const renderMainContent = () => (
    <>
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: mainWidth,
          height: mainHeight,
          opacity,
          filter: shadow
            ? `drop-shadow(${shadowOffsetX * scale}px ${shadowOffsetY * scale}px ${shadowBlur * scale}px ${getShadowColor()})`
            : undefined,
        }}
      >
        {renderShapeSvg()}
      </div>
      <ShapeInlineText element={element} scale={scale} visualPadding={visualPadding} />
    </>
  )

  return (
    <div
      style={{
        position: 'absolute',
        left: (x - visualPadding) * scale,
        top: (y - visualPadding) * scale,
        width: mainWidth,
        height: mainHeight + (hasReflection ? reflectionVisibleHeight + reflectionOffset : 0),
        overflow: 'visible',
        transform: rotation ? `rotate(${rotation}deg)` : undefined,
        transformOrigin: 'center center',
      }}
    >
      {renderMainContent()}

      {hasReflection && (
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: mainHeight + reflectionVisibleHeight + reflectionOffset,
            width: mainWidth,
            height: reflectionVisibleHeight,
            transform: 'scaleY(-1)',
            transformOrigin: 'center top',
            opacity: reflectionOpacity,
            WebkitMaskImage: maskImage,
            maskImage: maskImage,
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              position: 'absolute',
              left: 0,
              top: -reflectionSourceOffset,
              width: mainWidth,
              height: mainHeight,
            }}
          >
            {renderMainContent()}
          </div>
        </div>
      )}
    </div>
  )
}

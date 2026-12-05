import type { Brush } from '../enbx/brushes'
import type { TextLine } from './text'

export interface ShapePathItem {
  path: string
  isFilled: boolean
  isStroke: boolean
  fillRule?: 'nonzero' | 'evenodd'
  width?: number
  height?: number
}

export interface ShapeElement {
  type: 'shape'
  id: string
  rawXml?: string
  x: number
  y: number
  width: number
  height: number
  rotation?: number
  opacity?: number
  backgroundColor: string
  backgroundBrush?: Brush
  foregroundColor: string
  foregroundBrush?: Brush
  path: string
  fillRule?: 'nonzero' | 'evenodd'
  shapePaths?: ShapePathItem[]
  geometryType: string
  adjusts?: number[]
  inlineText?: TextLine[]
  borderWidth?: number
  borderColor?: string
  lineType?: string
  /** 虚线段长（线宽倍数，官方 DashStyle.Dashes 语义）；空数组代表实线 */
  strokeDashes?: number[]
  strokeLineCap?: 'butt' | 'round' | 'square'
  strokeLineJoin?: 'miter' | 'round' | 'bevel'
  /** 官方只在“线”类 ShapeType 上绘制箭头（Line/LineArrowEnd/...） */
  arrowStart?: boolean
  arrowEnd?: boolean
  /** 箭头虚线（线宽倍数）；官方 IsArrowDash=false 时为实线 */
  arrowDashes?: number[]
  arrowLineJoin?: 'miter' | 'round' | 'bevel'
  /** Geometry/PresetGeometry/Adjusts 的成对端点（ScaleX/ScaleY），用于直线类几何 */
  adjustPairs?: { x: number; y: number }[]
  flipHorizontal?: boolean
  flipVertical?: boolean
  shadow?: {
    offset: number
    opacity: number
    blurRadius: number
    angle: number
    color: string
  }
  reflection?: {
    offsetY: number
    opacity: number
    gradientStart: number
    gradientEnd: number
  }
}

export interface PictureElement {
  type: 'picture'
  id: string
  rawXml?: string
  x: number
  y: number
  width: number
  height: number
  sourceId: string
  pictureName: string
  alpha: number
  rotation: number
  bright?: number
  contrast?: number
  saturation?: number
  clippingShape?: string
  pictureRahmenType?: string | number
  rahmenThickness?: number
  rahmenColor?: string
  imageRahmenWidthIndex?: number
  glow?: { color: string; opacity: number; blurRadius: number }
  shadow?: ShapeElement['shadow']
  perspectiveShadow?: {
    matrix: [number, number, number, number, number, number]
    offsetY: number
    opacity: number
    blurRadius: number
    color: string
  }
  reflection?: {
    offsetY: number
    opacity: number
    startPoint: [number, number]
    endPoint: [number, number]
    stops: { offset: number; opacity: number }[]
    maskOpacity: number
  }
  displayRegion?: {
    x: number
    y: number
    width: number
    height: number
  }
  pictureSize?: {
    width: number
    height: number
  }
}

export interface VideoElement {
  type: 'video'
  id: string
  rawXml?: string
  x: number
  y: number
  width: number
  height: number
  sourceId: string
  mediaName: string
  rotation: number
  volume: number
  clipStart: number
  isLoopPlay: boolean
  isAutoPlay: boolean
  isCrossSlidePlay: boolean
  stopPlayPageNumber: number
  thumbnailSourceId?: string
}

export interface AudioElement {
  type: 'audio'
  id: string
  rawXml?: string
  x: number
  y: number
  width: number
  height: number
  rotation: number
  sourceId: string
  mediaName: string
  volume: number
  clipStart: number
  clipEnd: number | null
  playPoints: number[]
  isHidden: boolean
  isAutoPlay: boolean
  isLoopPlay: boolean
  isCrossSlidePlay: boolean
  stopPlayPageNumber: number
}

export interface FlashElement {
  type: 'flash'
  id: string
  rawXml?: string
  x: number
  y: number
  width: number
  height: number
  rotation: number
  sourceId: string
  /** 原始文件名，含扩展名 */
  flashName: string
  /** SWF 舞台原生宽度（FlashSaveInfo.FlashWidth，默认 99） */
  flashWidth: number
  /** SWF 舞台原生高度（FlashSaveInfo.FlashHeight，默认 99） */
  flashHeight: number
}

export interface TableCell {
  rowSpan: number
  columnSpan: number
  hMerged: boolean
  vMerged: boolean
  background?: string
  backgroundBrush?: Brush
  verticalAlignment?: 'Top' | 'Center' | 'Bottom'
  /** 官方 TableCellTextMarginExtension/TextMargin：左,上,右,下（表格单位，直接覆盖 CellHPadding/2） */
  textMargin?: { left: number; top: number; right: number; bottom: number }
  textLines: TextLine[]
}

export interface TableElement {
  type: 'table'
  id: string
  rawXml?: string
  x: number
  y: number
  width: number
  height: number
  rotation: number
  cellHPadding: number
  cellVPadding: number
  strokeColor: string
  strokeThickness: number
  headerFillColor?: string
  headerFillBrush?: Brush
  rowFillColors: string[]
  columnWidths: number[]
  rowHeights: number[]
  rows: TableCell[][]
}

export interface TopicSummarizeNode {
  id: string
  range: [number, number]
  title: string
  location?: { x: number; y: number }
}

export interface TopicRelationNode {
  id: string
  fromNodeId: string
  toNodeId: string
  title?: string
}

export interface TopicNode {
  id: string
  title: string
  textLines: TextLine[]
  textAlignment: 'Left' | 'Center' | 'Right'
  /** `Title/SizeToContent`：WidthAndHeight 表示节点外框随文本自动伸缩（缓存值可能过期）。 */
  sizeToContent?: 'Manual' | 'Height' | 'WidthAndHeight'
  /** `Title/ArrangingType`：Mongolian 表示官方竖排文本（字符自上而下排列）。 */
  arrangingType?: 'Horizontal' | 'Vertical' | 'Mongolian'
  location: {
    x: number
    y: number
  }
  /** `<Location>` 是否存在于保存数据中（存在时优先采用官方节点定位）。 */
  hasLocation?: boolean
  /** `<Expanded>`：保存的展开/折叠状态（false 表示官方默认折叠，隐藏子节点）。 */
  expanded?: boolean
  contentWidth: number
  contentHeight: number
  fillColor: string
  strokeColor: string
  textColor: string
  fontFamily: string
  fontSize: number
  children: TopicNode[]
}

export interface TopicElement {
  type: 'topic'
  id: string
  rawXml?: string
  x: number
  y: number
  width: number
  height: number
  rotation: number
  topicType: string
  mapType?: string | number
  branchType: string
  title: string
  textLines: TextLine[]
  textAlignment: 'Left' | 'Center' | 'Right'
  /** `Title/SizeToContent`：WidthAndHeight 表示外框随文本自动伸缩。 */
  sizeToContent?: 'Manual' | 'Height' | 'WidthAndHeight'
  /** `Title/ArrangingType`：Mongolian 表示官方竖排文本。 */
  arrangingType?: 'Horizontal' | 'Vertical' | 'Mongolian'
  contentWidth: number
  contentHeight: number
  fillColor: string
  strokeColor: string
  textColor: string
  fontFamily: string
  fontSize: number
  branchColor: string
  children: TopicNode[]
  summarizeNodes?: TopicSummarizeNode[]
  relationNodes?: TopicRelationNode[]
}

export interface CylinderElement {
  type: 'cylinder'
  id: string
  rawXml?: string
  x: number
  y: number
  width: number
  height: number
  rotation: number
  edgeThickness: number
  edgeColor: string
  topFillColor: string
  sideFillColor: string
  bottomFillColor: string
}

export interface ConeElement {
  type: 'cone'
  id: string
  rawXml?: string
  x: number
  y: number
  width: number
  height: number
  rotation: number
  edgeThickness: number
  edgeColor: string
  sideFillColor: string
  baseFillColor: string
}

export interface CubeElement {
  type: 'cube'
  id: string
  rawXml?: string
  x: number
  y: number
  width: number
  height: number
  rotation: number
  edgeThickness: number
  edgeColor: string
  topFillColor: string
  frontFillColor: string
  rightFillColor: string
}

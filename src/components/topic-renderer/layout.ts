import type { TextLine, TopicNode } from '../../types'
import { estimateTextBlockSize } from './text-style-utils'

export interface RenderNode {
  node: TopicNode
  nodeId: string
  level: number
  centerX: number
  centerY: number
  parentCenterX: number
  parentCenterY: number
  parentWidth: number
  parentHeight: number
  width: number
  height: number
  siblingCount: number
  hasChildren: boolean
  expanded: boolean
}

interface VerticalMeasure {
  node: TopicNode
  nodeWidth: number
  nodeHeight: number
  subtreeWidth: number
  children: VerticalMeasure[]
}

interface HorizontalMeasure {
  node: TopicNode
  nodeWidth: number
  nodeHeight: number
  subtreeHeight: number
  leftChildren: HorizontalMeasure[]
  rightChildren: HorizontalMeasure[]
}

// 官方水平间距按层级区分：根→一级约 57px，一级→更深层约 43px。
const HORIZONTAL_NODE_GAP_X = 57
const HORIZONTAL_NODE_DEEP_GAP_X = 43
const HORIZONTAL_NODE_GAP_Y = 26
const VERTICAL_NODE_GAP_X = 34
const VERTICAL_NODE_GAP_Y = 68
// 官方 MindMapNode.ContainerWidth：根节点 +55、一级节点 +34、更深层 +37。
// 保存的 ContentWidth 是文本编辑区宽度，节点外框需要补回左右边距与边框。
// 一级节点额外宽度实测：`元旦` 198.33+34≈233、`Unit 1` 317.26+34≈351。
export const ROOT_NODE_EXTRA_WIDTH = 55
export const FIRST_LEVEL_NODE_EXTRA_WIDTH = 34
export const CHILD_NODE_EXTRA_WIDTH = 37
// 官方节点外框高 = ceil(文本行高) + 10：`元旦` 24px 微软雅黑 → 42，
// 一级节点 27px → 46，`Unit 1` 68px Times New Roman → 89。
const TOPIC_NODE_VERTICAL_PADDING = 10

export function getNodeVisualSize(
  contentWidth: number,
  contentHeight: number,
  textLines: TextLine[],
  text: string,
  fontSize: number,
  isRoot = false,
  sizeToContent: 'Manual' | 'Height' | 'WidthAndHeight' = 'Manual',
  level = 1
): { width: number; height: number } {
  const textBlockSize = estimateTextBlockSize(textLines, text, fontSize)
  const extraWidth = isRoot
    ? ROOT_NODE_EXTRA_WIDTH
    : (level <= 1 ? FIRST_LEVEL_NODE_EXTRA_WIDTH : CHILD_NODE_EXTRA_WIDTH)
  // `SizeToContent=WidthAndHeight` 时官方按文本重新测量外框，解析出的
  // `ContentWidth/ContentHeight` 只是上次保存时的缓存，可能过期（如 `元旦` 的 96×36）。
  const autoWidth = sizeToContent === 'WidthAndHeight'
  const contentAreaWidth = autoWidth
    ? textBlockSize.width
    : (contentWidth > 0 ? contentWidth : textBlockSize.width)
  // `WidthAndHeight` 的节点高度同样按文本重新测量；保存的 `ContentWidth/Height`
  // 可能只是创建时的默认值（`元旦` 为 96×36）。根节点外框另有更大的上下留白，
  // 继续使用解析出的 `ContentHeight` 才能与官方一致。
  const contentAreaHeight = autoWidth && !isRoot
    ? Math.ceil(textBlockSize.height) + TOPIC_NODE_VERTICAL_PADDING
    : (contentHeight > 0 ? contentHeight : textBlockSize.height)
  return {
    width: Math.max(contentAreaWidth + extraWidth, 72),
    height: Math.max(contentAreaHeight, 34)
  }
}

export function sumWithGap(values: number[], gap: number): number {
  if (values.length === 0) return 0
  return values.reduce((sum, value) => sum + value, 0) + gap * (values.length - 1)
}

function measureVerticalNode(node: TopicNode, isNodeExpanded: (id: string) => boolean, level = 1): VerticalMeasure {
  const visualSize = getNodeVisualSize(node.contentWidth, node.contentHeight, node.textLines, node.title, node.fontSize, false, node.sizeToContent, level)
  const expanded = isNodeExpanded(node.id)
  const children = expanded ? node.children.map(child => measureVerticalNode(child, isNodeExpanded, level + 1)) : []
  const childrenWidth = sumWithGap(children.map(item => item.subtreeWidth), VERTICAL_NODE_GAP_X)
  return {
    node,
    nodeWidth: visualSize.width,
    nodeHeight: visualSize.height,
    subtreeWidth: Math.max(visualSize.width, childrenWidth),
    children
  }
}

function getHorizontalSiblingGap(items: HorizontalMeasure[]): number {
  if (items.length === 0) return HORIZONTAL_NODE_GAP_Y
  // 官方同层节点间距随节点高度变化：`元旦`（高 42）叶子间距实测 12px，
  // `Unit 1`（高 89）实测 26px，约为 `floor(0.3 × 节点高)`。一级分支
  // （节点自身还有子树）之间另加一倍间距：`元旦` 两个一级分支间距 24px。
  const maxNodeHeight = Math.max(...items.map(item => item.nodeHeight))
  const baseGap = Math.max(8, Math.floor(maxNodeHeight * 0.3))
  const isBranchLevel = items.some(item => item.node.children.length > 0)
  return isBranchLevel ? baseGap * 2 : baseGap
}

function measureHorizontalNode(node: TopicNode, isNodeExpanded: (id: string) => boolean, level = 1): HorizontalMeasure {
  const visualSize = getNodeVisualSize(node.contentWidth, node.contentHeight, node.textLines, node.title, node.fontSize, false, node.sizeToContent, level)
  const expanded = isNodeExpanded(node.id)
  const measuredChildren = expanded ? node.children.map(child => measureHorizontalNode(child, isNodeExpanded, level + 1)) : []
  const leftChildren = measuredChildren.filter(item => item.node.location.x < 0)
  const rightChildren = measuredChildren.filter(item => item.node.location.x >= 0)
  const leftHeight = sumWithGap(leftChildren.map(item => item.subtreeHeight), getHorizontalSiblingGap(leftChildren))
  const rightHeight = sumWithGap(rightChildren.map(item => item.subtreeHeight), getHorizontalSiblingGap(rightChildren))

  return {
    node,
    nodeWidth: visualSize.width,
    nodeHeight: visualSize.height,
    subtreeHeight: Math.max(visualSize.height, leftHeight, rightHeight),
    leftChildren,
    rightChildren
  }
}

function placeVerticalMeasuredNode(
  measured: VerticalMeasure,
  subtreeLeftX: number,
  topY: number,
  parent: { centerX: number; centerY: number; width: number; height: number },
  level: number,
  siblingCount: number,
  isNodeExpanded: (id: string) => boolean
): RenderNode[] {
  const centerX = subtreeLeftX + measured.subtreeWidth / 2
  const centerY = topY + measured.nodeHeight / 2
  const expanded = isNodeExpanded(measured.node.id)
  const current: RenderNode = {
    node: measured.node,
    nodeId: measured.node.id,
    level,
    centerX,
    centerY,
    parentCenterX: parent.centerX,
    parentCenterY: parent.centerY,
    parentWidth: parent.width,
    parentHeight: parent.height,
    width: measured.nodeWidth,
    height: measured.nodeHeight,
    siblingCount,
    hasChildren: measured.node.children.length > 0,
    expanded
  }

  if (measured.children.length === 0 || !expanded) {
    return [current]
  }

  const childrenTopY = centerY + measured.nodeHeight / 2 + VERTICAL_NODE_GAP_Y
  let childCursorX = centerX - sumWithGap(measured.children.map(item => item.subtreeWidth), VERTICAL_NODE_GAP_X) / 2
  const descendants: RenderNode[] = []
  measured.children.forEach(child => {
    descendants.push(
      ...placeVerticalMeasuredNode(
        child,
        childCursorX,
        childrenTopY,
        { centerX, centerY, width: measured.nodeWidth, height: measured.nodeHeight },
        level + 1,
        measured.children.length,
        isNodeExpanded
      )
    )
    childCursorX += child.subtreeWidth + VERTICAL_NODE_GAP_X
  })

  return [current, ...descendants]
}

function placeHorizontalSide(
  sideChildren: HorizontalMeasure[],
  side: -1 | 1,
  parent: { centerX: number; centerY: number; width: number; height: number },
  level: number,
  isNodeExpanded: (id: string) => boolean
): RenderNode[] {
  if (sideChildren.length === 0) return []

  const totalHeight = sumWithGap(sideChildren.map(item => item.subtreeHeight), getHorizontalSiblingGap(sideChildren))
  const siblingGapY = getHorizontalSiblingGap(sideChildren)
  let cursorY = parent.centerY - totalHeight / 2
  const rendered: RenderNode[] = []

  sideChildren.forEach(child => {
    const childCenterY = cursorY + child.subtreeHeight / 2
    const horizontalGap = level <= 1 ? HORIZONTAL_NODE_GAP_X : HORIZONTAL_NODE_DEEP_GAP_X
    const childCenterX = parent.centerX + side * (parent.width / 2 + horizontalGap + child.nodeWidth / 2)
    const expanded = isNodeExpanded(child.node.id)
    rendered.push({
      node: child.node,
      nodeId: child.node.id,
      level,
      centerX: childCenterX,
      centerY: childCenterY,
      parentCenterX: parent.centerX,
      parentCenterY: parent.centerY,
      parentWidth: parent.width,
      parentHeight: parent.height,
      width: child.nodeWidth,
      height: child.nodeHeight,
      siblingCount: sideChildren.length,
      hasChildren: child.node.children.length > 0,
      expanded
    })

    if (!expanded) {
      cursorY += child.subtreeHeight + siblingGapY
      return
    }

    rendered.push(
      ...placeHorizontalSide(
        child.leftChildren,
        -1,
        { centerX: childCenterX, centerY: childCenterY, width: child.nodeWidth, height: child.nodeHeight },
        level + 1,
        isNodeExpanded
      )
    )
    rendered.push(
      ...placeHorizontalSide(
        child.rightChildren,
        1,
        { centerX: childCenterX, centerY: childCenterY, width: child.nodeWidth, height: child.nodeHeight },
        level + 1,
        isNodeExpanded
      )
    )

    cursorY += child.subtreeHeight + siblingGapY
  })

  return rendered
}

export function buildRenderedNodes(
  children: TopicNode[],
  rootCenterX: number,
  rootCenterY: number,
  rootWidth: number,
  rootHeight: number,
  layoutMode: 'horizontal' | 'vertical',
  isNodeExpanded: (id: string) => boolean
): RenderNode[] {
  if (layoutMode === 'vertical') {
    const measured = children.map(child => measureVerticalNode(child, isNodeExpanded))
    const totalWidth = sumWithGap(measured.map(item => item.subtreeWidth), VERTICAL_NODE_GAP_X)
    let cursorX = rootCenterX - totalWidth / 2
    const topY = rootCenterY + rootHeight / 2 + VERTICAL_NODE_GAP_Y
    const rendered: RenderNode[] = []
    measured.forEach(item => {
      rendered.push(
        ...placeVerticalMeasuredNode(
          item,
          cursorX,
          topY,
          { centerX: rootCenterX, centerY: rootCenterY, width: rootWidth, height: rootHeight },
          1,
          measured.length,
          isNodeExpanded
        )
      )
      cursorX += item.subtreeWidth + VERTICAL_NODE_GAP_X
    })
    return rendered
  }

  const measured = children.map(child => measureHorizontalNode(child, isNodeExpanded))
  const leftChildren = measured.filter(item => item.node.location.x < 0)
  const rightChildren = measured.filter(item => item.node.location.x >= 0)
  return [
    ...placeHorizontalSide(
      leftChildren,
      -1,
      { centerX: rootCenterX, centerY: rootCenterY, width: rootWidth, height: rootHeight },
      1,
      isNodeExpanded
    ),
    ...placeHorizontalSide(
      rightChildren,
      1,
      { centerX: rootCenterX, centerY: rootCenterY, width: rootWidth, height: rootHeight },
      1,
      isNodeExpanded
    )
  ]
}

export function renderHorizontalBranchPath(entry: RenderNode, scale: number, branchType = 'Ellipse') {
  const childLeftX = (entry.centerX - entry.width / 2) * scale
  const childRightX = (entry.centerX + entry.width / 2) * scale
  const parentRightX = (entry.parentCenterX + entry.parentWidth / 2) * scale
  const parentLeftX = (entry.parentCenterX - entry.parentWidth / 2) * scale

  const childOnRight = entry.centerX >= entry.parentCenterX
  const startX = childOnRight ? parentRightX : parentLeftX
  const endX = childOnRight ? childLeftX : childRightX

  const startY = entry.parentCenterY * scale
  const endY = entry.centerY * scale

  const normBranch = (branchType || '').trim().toLowerCase()

  if (normBranch === 'straightline' || normBranch === '2') {
    return `M ${startX} ${startY} L ${endX} ${endY}`
  }

  if (normBranch === 'polylinewithradius' || normBranch === '1') {
    const midX = startX + (endX - startX) * 0.5
    const radius = Math.min(10 * scale, Math.abs(midX - startX) * 0.5, Math.abs(endY - startY) * 0.5)
    const dirX = childOnRight ? 1 : -1
    const dirY = endY >= startY ? 1 : -1

    if (Math.abs(endY - startY) < 2) {
      return `M ${startX} ${startY} L ${endX} ${endY}`
    }

    return [
      `M ${startX} ${startY}`,
      `L ${midX - radius * dirX} ${startY}`,
      `Q ${midX} ${startY} ${midX} ${startY + radius * dirY}`,
      `L ${midX} ${endY - radius * dirY}`,
      `Q ${midX} ${endY} ${midX + radius * dirX} ${endY}`,
      `L ${endX} ${endY}`
    ].join(' ')
  }

  if (normBranch === 'ellipse' || normBranch === 'beziercurve' || normBranch === '0' || normBranch === '') {
    // 官方 `EllipseBranchGeometry`：
    // - 根 → 一级：起点从根节点中心再沿子节点方向偏移 `0.8 × 根节点半宽`，
    //   然后直接用一个椭圆弧接到一级节点外缘（半径 = |dx|, |dy|，四分之一椭圆）。
    // - 一级 → 更深层：先沿水平方向画 15px 直线，再以 (|dx|-15, |dy|) 为半径
    //   画椭圆弧，因此曲线在父节点外缘附近先保持水平、再急转到子节点中心。
    const direction = childOnRight ? 1 : -1
    const dy = Math.abs(endY - startY)
    if (entry.level <= 1) {
      const originX = (entry.parentCenterX + direction * entry.parentWidth * 0.4) * scale
      const rx = Math.abs(endX - originX)
      if (rx < 0.01 || dy < 0.01) {
        return `M ${originX} ${startY} L ${endX} ${endY}`
      }
      const clockwise = (childOnRight && endY < startY) || (!childOnRight && endY > startY)
      return `M ${originX} ${startY} A ${rx} ${dy} 0 0 ${clockwise ? 1 : 0} ${endX} ${endY}`
    }

    const lineX = startX + direction * 15 * scale
    const rx = Math.abs(endX - lineX)
    if (rx < 0.01 || dy < 0.01) {
      return `M ${startX} ${startY} L ${endX} ${endY}`
    }
    const dx = endX - lineX
    // 官方 `GetBranchArcDirectionFromVector`：向量同号（或同负）时逆时针，否则顺时针。
    const counterclockwise = (dx > 0 && endY - startY > 0) || (dx < 0 && endY - startY < 0)
    return [
      `M ${startX} ${startY}`,
      `L ${lineX} ${startY}`,
      `A ${rx} ${dy} 0 0 ${counterclockwise ? 0 : 1} ${endX} ${endY}`
    ].join(' ')
  }

  // 其他分支类型：保持原有贝塞尔近似
  const dx = Math.max(36 * scale, Math.abs(endX - startX) * 0.52)
  const direction = childOnRight ? 1 : -1
  const c1x = startX + dx * direction
  const c2x = endX - dx * direction

  return `M ${startX} ${startY} C ${c1x} ${startY}, ${c2x} ${endY}, ${endX} ${endY}`
}

export function renderVerticalBranchPath(entry: RenderNode, scale: number, branchType = 'PolyLineWithRadius') {
  const parentBottomX = entry.parentCenterX * scale
  const parentBottomY = (entry.parentCenterY + entry.parentHeight / 2) * scale
  const childTopX = entry.centerX * scale
  const childTopY = (entry.centerY - entry.height / 2) * scale

  const normBranch = (branchType || '').trim().toLowerCase()

  if (normBranch === 'straightline' || normBranch === '2' || entry.siblingCount === 1) {
    return `M ${parentBottomX} ${parentBottomY} L ${childTopX} ${childTopY}`
  }

  if (normBranch === 'ellipse' || normBranch === 'beziercurve' || normBranch === '0') {
    const dy = Math.max(24 * scale, Math.abs(childTopY - parentBottomY) * 0.5)
    return `M ${parentBottomX} ${parentBottomY} C ${parentBottomX} ${parentBottomY + dy}, ${childTopX} ${childTopY - dy}, ${childTopX} ${childTopY}`
  }

  // 默认：带圆角折线 (PolyLineWithRadius)
  const middleY = parentBottomY + (childTopY - parentBottomY) * 0.55
  const radius = Math.min(14 * scale, Math.max(4 * scale, Math.abs(childTopX - parentBottomX) * 0.25))
  const dir = childTopX >= parentBottomX ? 1 : -1

  return [
    `M ${parentBottomX} ${parentBottomY}`,
    `L ${parentBottomX} ${middleY - radius}`,
    `Q ${parentBottomX} ${middleY} ${parentBottomX + radius * dir} ${middleY}`,
    `L ${childTopX - radius * dir} ${middleY}`,
    `Q ${childTopX} ${middleY} ${childTopX} ${middleY + radius}`,
    `L ${childTopX} ${childTopY}`
  ].join(' ')
}

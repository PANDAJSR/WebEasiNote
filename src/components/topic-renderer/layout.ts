import type { TextLine, TopicNode } from '../../types'
import { estimateTextBlockSize, estimateVerticalTextBlockSize } from './text-style-utils'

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
  /** 计算同层竖直间距时使用的尺寸：竖排节点用行高，横排节点用节点高度。 */
  spacingHeight: number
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
  level = 1,
  arrangingType: 'Horizontal' | 'Vertical' | 'Mongolian' = 'Horizontal'
): { width: number; height: number } {
  const extraWidth = isRoot
    ? ROOT_NODE_EXTRA_WIDTH
    : (level <= 1 ? FIRST_LEVEL_NODE_EXTRA_WIDTH : CHILD_NODE_EXTRA_WIDTH)
  // `SizeToContent=WidthAndHeight` 时官方按文本重新测量外框，解析出的
  // `ContentWidth/ContentHeight` 只是上次保存时的缓存，可能过期（如 `元旦` 的 96×36）。
  const autoWidth = sizeToContent === 'WidthAndHeight'

  // 官方 `ArrangingType=Mongolian` 竖排：ContentWidth 是单列横向厚度，
  // ContentHeight 是字符自上而下累加的高度，外框宽度同样补层级额外宽。
  if (arrangingType === 'Mongolian' || arrangingType === 'Vertical') {
    const verticalSize = estimateVerticalTextBlockSize(textLines, text, fontSize)
    // 竖排节点的保存值（ContentWidth=列厚、ContentHeight=整列长度）与官方
    // 渲染完全一致：根节点 40px×8 字 → 53 / 343；实测官方外框 108×343。
    const thickness = contentWidth > 0 ? contentWidth : verticalSize.width
    const textLength = contentHeight > 0 ? contentHeight : verticalSize.height
    return {
      width: Math.max(thickness + extraWidth, 72),
      height: Math.max(textLength, 34)
    }
  }

  const textBlockSize = estimateTextBlockSize(textLines, text, fontSize)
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

function getVerticalSpacingHeight(node: TopicNode, fallbackHeight: number): number {
  if (node.arrangingType !== 'Mongolian' && node.arrangingType !== 'Vertical') {
    return fallbackHeight
  }
  // 官方竖排节点间距按字符步进（即字号）计算：40px → floor(0.3×40)=12，
  // 实测 `说话/睡觉`、`神态/动作/语言` 外框间距均约 12px。
  return node.fontSize || fallbackHeight
}

export function sumWithGap(values: number[], gap: number): number {
  if (values.length === 0) return 0
  return values.reduce((sum, value) => sum + value, 0) + gap * (values.length - 1)
}

function measureVerticalNode(node: TopicNode, isNodeExpanded: (id: string) => boolean, level = 1): VerticalMeasure {
  const visualSize = getNodeVisualSize(node.contentWidth, node.contentHeight, node.textLines, node.title, node.fontSize, false, node.sizeToContent, level, node.arrangingType)
  const expanded = isNodeExpanded(node.id)
  const children = expanded
    ? node.children.filter(child => isNodeExpanded(child.id)).map(child => measureVerticalNode(child, isNodeExpanded, level + 1))
    : []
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
  // 竖排节点（`Mongolian`）的节点高度是整列文字长度，官方仍按单行行高
  // 计算间距（实测 `说话/睡觉`、`神态/动作/语言` 间距约 12px）。
  const maxNodeHeight = Math.max(...items.map(item => item.spacingHeight))
  const baseGap = Math.max(8, Math.floor(maxNodeHeight * 0.3))
  const isBranchLevel = items.some(item => item.node.children.length > 0)
  return isBranchLevel ? baseGap * 2 : baseGap
}

function measureHorizontalNode(node: TopicNode, isNodeExpanded: (id: string) => boolean, level = 1): HorizontalMeasure {
  const visualSize = getNodeVisualSize(node.contentWidth, node.contentHeight, node.textLines, node.title, node.fontSize, false, node.sizeToContent, level, node.arrangingType)
  const expanded = isNodeExpanded(node.id)
  const measuredChildren = expanded
    ? node.children.filter(child => isNodeExpanded(child.id)).map(child => measureHorizontalNode(child, isNodeExpanded, level + 1))
    : []
  const leftChildren = measuredChildren.filter(item => item.node.location.x < 0)
  const rightChildren = measuredChildren.filter(item => item.node.location.x >= 0)
  const leftHeight = sumWithGap(leftChildren.map(item => item.subtreeHeight), getHorizontalSiblingGap(leftChildren))
  const rightHeight = sumWithGap(rightChildren.map(item => item.subtreeHeight), getHorizontalSiblingGap(rightChildren))

  return {
    node,
    nodeWidth: visualSize.width,
    nodeHeight: visualSize.height,
    spacingHeight: getVerticalSpacingHeight(node, visualSize.height),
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
  const expanded = measured.children.length > 0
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
    const expanded = child.leftChildren.length > 0 || child.rightChildren.length > 0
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
    const visibleChildren = children.filter(child => isNodeExpanded(child.id))
    const measured = visibleChildren.map(child => measureVerticalNode(child, isNodeExpanded))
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

  // 官方保存的 `<Node><Location>` 就是节点相对根节点中心的锚点，且与官方
  // 渲染像素一致（右侧为右缘、左侧为左缘）。锚点取顶边还是底边由官方
  // `MindTreeService.GetNodePostion` 决定：用子树长度铺排后，槽位中心在
  // 父节点中心上方即为 Top（Location 记顶边），否则为 Bottom（记底边）。
  // 这里先按官方 `GetNodeLengthInfo` 复算子树长度，再结合保存的 Location。
  const visibleChildren = children.filter(child => isNodeExpanded(child.id))
  if (visibleChildren.length > 0 && visibleChildren.every(child => hasSavedLocations(child, isNodeExpanded))) {
    return placeHorizontalBySavedLocation(
      visibleChildren,
      rootCenterX,
      rootCenterY,
      1,
      isNodeExpanded,
      { centerX: rootCenterX, centerY: rootCenterY, width: rootWidth, height: rootHeight }
    )
  }

  const measured = visibleChildren.map(child => measureHorizontalNode(child, isNodeExpanded))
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

function hasSavedLocations(node: TopicNode, isNodeVisible: (id: string) => boolean): boolean {
  if (!node.hasLocation) return false
  // 旧格式的占位 `Location`（`1,1` / `0,0`）并非真实布局坐标。
  if (node.location.x === 1 && node.location.y === 1) return false
  if (node.location.x === 0 && node.location.y === 0) return false
  return node.children
    .filter(child => isNodeVisible(child.id))
    .every(child => hasSavedLocations(child, isNodeVisible))
}

/** 官方 `GetLength` = `ContentHeight`；保存值即官方布局输入。 */
function getSavedContentLength(node: TopicNode): number {
  return node.contentHeight > 0 ? node.contentHeight : 1
}

/**
 * 官方 `MapLocationAdapter.GetNodeLengthInfo`：
 * `desireLength = max(ContentHeight, Σ 子节点 desireLength + (n-1)×NodeOffset)`，
 * 其中 `NodeOffset = 12`。
 */
function getDesireLength(node: TopicNode, isNodeExpanded: (id: string) => boolean): number {
  const expanded = node.children.filter(child => isNodeExpanded(child.id))
  if (expanded.length === 0) {
    return getSavedContentLength(node)
  }
  let sum = 0
  for (const child of expanded) {
    sum += getDesireLength(child, isNodeExpanded)
  }
  sum += (expanded.length - 1) * 12
  return Math.max(sum, getSavedContentLength(node))
}

/**
 * 用保存的 `<Location>` 还原官方节点位置。
 * - 右侧节点 `x` 为右缘（`centerX = rootX + x - width/2`），左侧为左缘；
 * - 顶边锚点 `centerY = rootY + y + height/2`，底边锚点减半高；
 * - 顶/底由官方槽位中心与父节点中心比较得出（`GetNodePostion`）。
 */
function placeHorizontalBySavedLocation(
  children: TopicNode[],
  rootCenterX: number,
  rootCenterY: number,
  level: number,
  isNodeExpanded: (id: string) => boolean,
  parent: { centerX: number; centerY: number; width: number; height: number }
): RenderNode[] {
  const rendered: RenderNode[] = []
  const visibleChildren = children.filter(child => isNodeExpanded(child.id))
  // 官方 `GetSortedFirstNodes`：先右后左，保持原始顺序。
  const groups = [
    visibleChildren.filter(child => child.location.x >= 0),
    visibleChildren.filter(child => child.location.x < 0)
  ]

  for (const group of groups) {
    if (group.length === 0) continue
    // 官方 `GetChildrenStartLocation`：一级节点用 `TreeOffset=24`，更深用 12。
    const offset = level === 1 ? 24 : 12
    const expandedNodes = group.filter(child => isNodeExpanded(child.id))
    const lengths = expandedNodes.map(child => getDesireLength(child, isNodeExpanded))
    const totalLength = lengths.reduce((sum, value) => sum + value, 0)
      + Math.max(0, expandedNodes.length - 1) * offset
    let cursorY = parent.centerY - totalLength / 2

    for (const child of group) {
      const size = getNodeVisualSize(
        child.contentWidth,
        child.contentHeight,
        child.textLines,
        child.title,
        child.fontSize,
        false,
        child.sizeToContent,
        level,
        child.arrangingType
      )
      const centerX = child.location.x >= 0
        ? rootCenterX + child.location.x - size.width / 2
        : rootCenterX + child.location.x + size.width / 2

      const expanded = child.children.some(grandchild => isNodeExpanded(grandchild.id))
      const desireLength = getDesireLength(child, isNodeExpanded)
      const slotCenterY = cursorY + desireLength / 2
      const topAnchored = slotCenterY <= parent.centerY
      const centerY = topAnchored
        ? rootCenterY + child.location.y + size.height / 2
        : rootCenterY + child.location.y - size.height / 2

      rendered.push({
        node: child,
        nodeId: child.id,
        level,
        centerX,
        centerY,
        parentCenterX: parent.centerX,
        parentCenterY: parent.centerY,
        parentWidth: parent.width,
        parentHeight: parent.height,
        width: size.width,
        height: size.height,
        siblingCount: group.length,
        hasChildren: child.children.length > 0,
        expanded
      })

      cursorY += desireLength + offset

      if (expanded && child.children.length > 0) {
        rendered.push(
          ...placeHorizontalBySavedLocation(
            child.children,
            rootCenterX,
            rootCenterY,
            level + 1,
            isNodeExpanded,
            { centerX, centerY, width: size.width, height: size.height }
          )
        )
      }
    }
  }
  return rendered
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

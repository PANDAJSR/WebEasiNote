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

// 官方 `MindMapLocationAdapter.GetCurrentXDistance`：根→一级 56px，
// 一级→二级 42px，更深层 40px（从父节点外框边缘到子节点外框边缘）。
const HORIZONTAL_NODE_GAP_X = 56
const HORIZONTAL_NODE_LEVEL2_GAP_X = 42
const HORIZONTAL_NODE_DEEP_GAP_X = 40
// 官方同层竖直偏移：根的直接子节点用 `TreeOffset=24`，更深层用 `NodeOffset=12`。
const HORIZONTAL_FIRST_LEVEL_OFFSET = 24
const HORIZONTAL_NODE_OFFSET = 12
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
  // `SizeToContent=WidthAndHeight` 时官方会按文本重新测量外框，解析出的
  // `ContentWidth/ContentHeight` 只是上次保存时的缓存，可能过期（如 `元旦` 的 96×36）。
  // 但实测多级思维导图的保存宽度与官方渲染一致，直接用文本估算会随字符增多产生
  // 累计偏差（深层节点整体偏移）；因此宽度优先采用保存的 `ContentWidth`，高度
  // 仍对非根 `WidthAndHeight` 节点按文本重测，避免过期高度。
  const autoHeight = sizeToContent === 'WidthAndHeight' && !isRoot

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
  const contentAreaWidth = contentWidth > 0 ? contentWidth : textBlockSize.width
  // `WidthAndHeight` 的节点高度同样按文本重新测量；保存的 `ContentWidth/Height`
  // 可能只是创建时的默认值（`元旦` 为 96×36）。根节点外框另有更大的上下留白，
  // 继续使用解析出的 `ContentHeight` 才能与官方一致。
  const contentAreaHeight = autoHeight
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

/** 官方 `GetCurrentXDistance`：子节点层数（根的直接子节点为 1）决定水平间距。 */
function getHorizontalGapX(childLevel: number): number {
  if (childLevel <= 1) return HORIZONTAL_NODE_GAP_X
  if (childLevel === 2) return HORIZONTAL_NODE_LEVEL2_GAP_X
  return HORIZONTAL_NODE_DEEP_GAP_X
}

/** 官方同层竖直偏移：根的直接子节点用 TreeOffset，其余用 NodeOffset。 */
function getHorizontalSiblingOffset(childLevel: number): number {
  return childLevel <= 1 ? HORIZONTAL_FIRST_LEVEL_OFFSET : HORIZONTAL_NODE_OFFSET
}

function measureHorizontalNode(node: TopicNode, isNodeExpanded: (id: string) => boolean, level = 1): HorizontalMeasure {
  const visualSize = getNodeVisualSize(node.contentWidth, node.contentHeight, node.textLines, node.title, node.fontSize, false, node.sizeToContent, level, node.arrangingType)
  const expanded = isNodeExpanded(node.id)
  const measuredChildren = expanded
    ? node.children.filter(child => isNodeExpanded(child.id)).map(child => measureHorizontalNode(child, isNodeExpanded, level + 1))
    : []
  const leftChildren = measuredChildren.filter(item => item.node.location.x < 0)
  const rightChildren = measuredChildren.filter(item => item.node.location.x >= 0)

  // 官方 `GetNodeLengthInfo`：`DesireLength = max(ContentHeight, Σ 子节点
  // DesireLength + (n-1)×NodeOffset(12))`。它只取决于子树，与保存的
  // `<Location>` 无关；旧课件里的 Location 可能只是过期缓存。
  const childSum = measuredChildren.reduce((sum, item) => sum + item.subtreeHeight, 0)
    + Math.max(0, measuredChildren.length - 1) * HORIZONTAL_NODE_OFFSET
  const desireLength = Math.max(visualSize.height, childSum)

  return {
    node,
    nodeWidth: visualSize.width,
    nodeHeight: visualSize.height,
    spacingHeight: getVerticalSpacingHeight(node, visualSize.height),
    subtreeHeight: desireLength,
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
  isNodeExpanded: (id: string) => boolean,
  rootCenterX: number,
  trustSavedX: boolean
): RenderNode[] {
  if (sideChildren.length === 0) return []

  // 官方 `GetChildrenStartLocation` + `GetNextStartLocation`：按 sibling 的
  // DesireLength 依次排布，根的直接子节点用 TreeOffset=24，更深层用 12。
  const siblingOffset = getHorizontalSiblingOffset(level)
  const totalHeight = sideChildren.reduce((sum, item) => sum + item.subtreeHeight, 0)
    + Math.max(0, sideChildren.length - 1) * siblingOffset
  let cursorY = parent.centerY - totalHeight / 2
  const horizontalGap = getHorizontalGapX(level)
  const rendered: RenderNode[] = []

  sideChildren.forEach(child => {
    // 官方 `GetNodeLocation` 的 Y = startY + DesireLength / 2；Top/Bottom 锚点
    // 最终节点中心都落在该位置（`BranchEndOffset = 节点高度/2`）。
    const childCenterY = cursorY + child.subtreeHeight / 2
    // 保存的 `<Location>.x` 是节点外框边缘相对根节点中心的偏移（右侧为右缘，
    // 左侧为左缘）。当它与按层级间距算出的位置一致时，它比我们估算的节点
    // 宽度更精确，直接采用；否则说明 Location 只是过期缓存，改用结构位置。
    const childCenterX = trustSavedX && child.node.hasLocation
      ? (child.node.location.x >= 0
          ? rootCenterX + child.node.location.x - child.nodeWidth / 2
          : rootCenterX + child.node.location.x + child.nodeWidth / 2)
      : parent.centerX + side * (parent.width / 2 + horizontalGap + child.nodeWidth / 2)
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
      cursorY += child.subtreeHeight + siblingOffset
      return
    }

    rendered.push(
      ...placeHorizontalSide(
        child.leftChildren,
        -1,
        { centerX: childCenterX, centerY: childCenterY, width: child.nodeWidth, height: child.nodeHeight },
        level + 1,
        isNodeExpanded,
        rootCenterX,
        trustSavedX
      )
    )
    rendered.push(
      ...placeHorizontalSide(
        child.rightChildren,
        1,
        { centerX: childCenterX, centerY: childCenterY, width: child.nodeWidth, height: child.nodeHeight },
        level + 1,
        isNodeExpanded,
        rootCenterX,
        trustSavedX
      )
    )

    cursorY += child.subtreeHeight + siblingOffset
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
  isNodeExpanded: (id: string) => boolean,
  mapType = ''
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

  // 官方 `MapLocationAdapter.RefreshNodeLocationByTree` 在打开课件时会按树
  // 结构重新计算位置：节点的 y 只由 `DesireLength` 槽位决定，x 只由层级
  // 间距决定。保存的 `<Node><Location>` 可能只是编辑时的过期缓存（例如
  // 多个节点都记成 `0,0`），不能直接用于渲染；但 Location 正确的课件里
  // 它比我们估算的节点宽度更精确，因此先校验再决定是否采用 x。
  const visibleChildren = children.filter(child => isNodeExpanded(child.id))
  // 鱼骨图使用另一套官方布局（公共脊柱 + 上下竖肋），保存的 `<Location>`
  // 直接记录了这套几何；这里沿用保存位置，避免退化成普通思维导图。
  if (String(mapType).toLowerCase().includes('fishbone') && visibleChildren.length > 0) {
    return placeHorizontalBySavedLocation(visibleChildren, rootCenterX, rootCenterY, 1, isNodeExpanded, {
      centerX: rootCenterX, centerY: rootCenterY, width: rootWidth, height: rootHeight
    })
  }
  const measured = visibleChildren.map(child => measureHorizontalNode(child, isNodeExpanded))
  const trustSavedX = savedXLooksConsistent(visibleChildren, rootWidth, isNodeExpanded)
  const leftChildren = measured.filter(item => item.node.location.x < 0)
  const rightChildren = measured.filter(item => item.node.location.x >= 0)
  return [
    ...placeHorizontalSide(
      leftChildren,
      -1,
      { centerX: rootCenterX, centerY: rootCenterY, width: rootWidth, height: rootHeight },
      1,
      isNodeExpanded,
      rootCenterX,
      trustSavedX
    ),
    ...placeHorizontalSide(
      rightChildren,
      1,
      { centerX: rootCenterX, centerY: rootCenterY, width: rootWidth, height: rootHeight },
      1,
      isNodeExpanded,
      rootCenterX,
      trustSavedX
    )
  ]
}

/**
 * 校验保存的 `<Node><Location>.x` 是否与官方结构布局一致。
 * 一级节点的 `Location.x` 应为 `±(根节点宽/2 + 56 + 子节点宽)`；不一致
 * 说明这些 Location 只是过期缓存（`B05` 的单层 10 子节点、4 级深度等），
 * 必须忽略它们重新按结构排布。
 */
function savedXLooksConsistent(
  children: TopicNode[],
  rootWidth: number,
  isNodeExpanded: (id: string) => boolean
): boolean {
  const visible = children.filter(child => isNodeExpanded(child.id))
  if (visible.length === 0) return false
  for (const child of visible) {
    if (!child.hasLocation) return false
    if (child.location.x === 0) return false
    const size = getNodeVisualSize(
      child.contentWidth,
      child.contentHeight,
      child.textLines,
      child.title,
      child.fontSize,
      false,
      child.sizeToContent,
      1,
      child.arrangingType
    )
    const expected = rootWidth / 2 + HORIZONTAL_NODE_GAP_X + size.width
    if (Math.abs(Math.abs(child.location.x) - expected) > 10) return false
  }
  return true
}

/** 官方 `GetLength` = `ContentHeight`。 */
function getSavedContentLength(node: TopicNode): number {
  return node.contentHeight > 0 ? node.contentHeight : 1
}

/** 官方 `GetNodeLengthInfo`：`max(ContentHeight, Σ 子 DesireLength + (n-1)×12)`。 */
function getDesireLength(node: TopicNode, isNodeExpanded: (id: string) => boolean): number {
  const expanded = node.children.filter(child => isNodeExpanded(child.id))
  if (expanded.length === 0) return getSavedContentLength(node)
  let sum = 0
  for (const child of expanded) sum += getDesireLength(child, isNodeExpanded)
  sum += (expanded.length - 1) * 12
  return Math.max(sum, getSavedContentLength(node))
}

/** 鱼骨图沿用保存的 `<Location>` 几何（公共脊柱布局）。 */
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
  const groups = [
    visibleChildren.filter(child => child.location.x >= 0),
    visibleChildren.filter(child => child.location.x < 0)
  ]

  for (const group of groups) {
    if (group.length === 0) continue
    const offset = level === 1 ? 24 : 12
    const lengths = group.map(child => getDesireLength(child, isNodeExpanded))
    const totalLength = lengths.reduce((sum, value) => sum + value, 0)
      + Math.max(0, group.length - 1) * offset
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

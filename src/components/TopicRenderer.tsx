import { useState } from 'react'
import type { TopicElement, TopicNode } from '../types'
import { TopicNodeBox } from './topic-renderer/TopicNodeBox'
import {
  buildRenderedNodes,
  getNodeVisualSize,
  renderHorizontalBranchPath,
  renderVerticalBranchPath
} from './topic-renderer/layout'

interface TopicRendererProps {
  element: TopicElement
  scale: number
  slideWidth: number
  slideHeight: number
}

type TopicLayoutMode = 'horizontal' | 'vertical'

/** 官方保存的隐藏节点：`<Expanded>False</Expanded>` 表示节点当前被折叠在父节点内，
 * 静态渲染时整棵可见子树只包含 `Expanded` 为 true 的节点。 */
function collectHiddenNodeIds(nodes: TopicNode[]): string[] {
  const ids: string[] = []
  for (const node of nodes) {
    if (node.expanded === false) {
      ids.push(node.id)
    }
    if (node.children.length > 0) {
      ids.push(...collectHiddenNodeIds(node.children))
    }
  }
  return ids
}

export function TopicRenderer({ element, scale, slideWidth, slideHeight }: TopicRendererProps) {
  const [hiddenNodeIds, setHiddenNodeIds] = useState<Set<string>>(
    () => new Set(collectHiddenNodeIds(element.children))
  )
  const rootCenterX = element.x
  const rootCenterY = element.y
  const rootVisualSize = getNodeVisualSize(
    element.contentWidth,
    element.contentHeight,
    element.textLines,
    element.title,
    element.fontSize,
    true,
    element.sizeToContent,
    1,
    element.arrangingType
  )
  const rootWidth = rootVisualSize.width
  const rootHeight = rootVisualSize.height
  const normMapType = String(element.mapType || element.topicType || '').trim().toLowerCase()
  const layoutMode: TopicLayoutMode =
    normMapType === 'organization' ||
    normMapType === '2' ||
    normMapType === 'downmap' ||
    normMapType === 'orgdownmap' ||
    normMapType === '3' ||
    normMapType === '4'
      ? 'vertical'
      : 'horizontal'
  const rootHasChildren = element.children.length > 0
  const rootExpanded = element.children.some(child => !hiddenNodeIds.has(child.id))
  const isNodeExpanded = (id: string) => !hiddenNodeIds.has(id)
  const toggleNodeChildren = (children: TopicNode[]) => {
    setHiddenNodeIds(previous => {
      const next = new Set(previous)
      const anyVisible = children.some(child => !previous.has(child.id))
      for (const child of children) {
        if (anyVisible) {
          next.add(child.id)
        } else {
          next.delete(child.id)
        }
      }
      return next
    })
  }
  const toggleNodeExpanded = (id: string) => {
    if (id === element.id) {
      toggleNodeChildren(element.children)
      return
    }
    const find = (nodes: TopicNode[]): TopicNode | null => {
      for (const node of nodes) {
        if (node.id === id) return node
        const found = find(node.children)
        if (found) return found
      }
      return null
    }
    const target = find(element.children)
    if (target) toggleNodeChildren(target.children)
  }

  const renderedNodes = buildRenderedNodes(
    element.children,
    rootCenterX,
    rootCenterY,
    rootWidth,
    rootHeight,
    layoutMode,
    isNodeExpanded,
    normMapType
  )

  const rootBottomY = rootCenterY + rootHeight / 2

  // 根节点的折叠按钮按「有子节点的那一侧」分别渲染。官方在根节点左右两侧
  // 都挂了子节点时，两侧各有一个折叠按钮（B05 第 6/7/8/9 页）；此前只画了
  // 右侧一个，左侧分支折叠按钮整体缺失。
  const rootDirectChildren = renderedNodes.filter(entry => entry.level === 1)
  const rootHasLeftChildren = rootDirectChildren.some(entry => entry.centerX < rootCenterX)
  const rootHasRightChildren = rootDirectChildren.some(entry => entry.centerX >= rootCenterX)

  const renderRootToggle = (key: string, left: number, top: number, label: string) => (
    <button
      key={key}
      type='button'
      onClick={() => toggleNodeExpanded(element.id)}
      style={{
        position: 'absolute',
        left: left * scale,
        top: top * scale,
        width: 14 * scale,
        height: 14 * scale,
        borderRadius: '50%',
        // 官方折叠按钮是「蓝灰实心圆 + 白色横杠 + 白色外圈」，不是白底蓝边。
        border: `${1.5 * scale}px solid #ffffff`,
        backgroundColor: '#95aad8',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: '#ffffff',
        boxSizing: 'border-box',
        cursor: 'pointer',
        pointerEvents: 'auto',
        zIndex: 20,
        padding: 0
      }}
      aria-label={label}
    >
      <span
        style={{
          position: 'relative',
          display: 'block',
          width: 8 * scale,
          height: 2 * scale,
          borderRadius: 1 * scale,
          backgroundColor: '#ffffff'
        }}
      >
        {!rootExpanded && (
          <span
            style={{
              position: 'absolute',
              left: (8 * scale - 2 * scale) / 2,
              top: (2 * scale - 8 * scale) / 2,
              width: 2 * scale,
              height: 8 * scale,
              borderRadius: 1 * scale,
              backgroundColor: '#ffffff'
            }}
          />
        )}
      </span>
    </button>
  )

  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: slideWidth * scale,
        height: slideHeight * scale,
        transform: element.rotation ? `rotate(${element.rotation}deg)` : undefined,
        transformOrigin: `${rootCenterX * scale}px ${rootCenterY * scale}px`,
        pointerEvents: 'none'
      }}
    >
      <svg
        width='100%'
        height='100%'
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          overflow: 'visible'
        }}
      >
        {renderedNodes.map(entry => (
          <path
            key={`branch-${entry.node.id}`}
            d={
              layoutMode === 'vertical'
                ? renderVerticalBranchPath(entry, scale, element.branchType)
                : renderHorizontalBranchPath(entry, scale, element.branchType)
            }
            fill='none'
            stroke={element.branchColor}
            strokeWidth={(entry.level === 1 ? 4 : 3) * scale}
            strokeLinecap='round'
            strokeLinejoin='round'
          />
        ))}

        {/* 跨节点关联连线 (RelationNodes) */}
        {element.relationNodes?.map(rel => {
          const fromEntry = renderedNodes.find(n => n.node.id === rel.fromNodeId)
          const toEntry = renderedNodes.find(n => n.node.id === rel.toNodeId)
          if (!fromEntry || !toEntry) return null
          const x1 = fromEntry.centerX * scale
          const y1 = fromEntry.centerY * scale
          const x2 = toEntry.centerX * scale
          const y2 = toEntry.centerY * scale
          const midX = (x1 + x2) / 2
          const midY = Math.min(y1, y2) - 35 * scale
          return (
            <g key={rel.id}>
              <path
                d={`M ${x1} ${y1} Q ${midX} ${midY} ${x2} ${y2}`}
                fill='none'
                stroke={element.branchColor}
                strokeWidth={2.5 * scale}
                strokeDasharray={`${6 * scale} ${4 * scale}`}
              />
              {rel.title && (
                <text
                  x={midX}
                  y={midY - 6 * scale}
                  fill={element.textColor}
                  fontSize={11 * scale}
                  textAnchor='middle'
                >
                  {rel.title}
                </text>
              )}
            </g>
          )
        })}
      </svg>

      {rootHasChildren && (layoutMode === 'vertical'
        ? renderRootToggle('bottom', rootCenterX - 7, rootBottomY - 14, rootExpanded ? '折叠子节点' : '展开子节点')
        : (
          <>
            {rootHasRightChildren && renderRootToggle(
              'right',
              rootCenterX + rootWidth / 2 - 14,
              rootCenterY - 7,
              rootExpanded ? '折叠子节点' : '展开子节点'
            )}
            {rootHasLeftChildren && renderRootToggle(
              'left',
              rootCenterX - rootWidth / 2,
              rootCenterY - 7,
              rootExpanded ? '折叠子节点' : '展开子节点'
            )}
          </>
        ))}

      <TopicNodeBox
        x={rootCenterX - rootWidth / 2}
        y={rootCenterY - rootHeight / 2}
        width={rootWidth}
        height={rootHeight}
        title={element.title}
        textLines={element.textLines}
        fillColor={element.fillColor}
        strokeColor={element.strokeColor}
        textColor={element.textColor}
        textAlignment={element.textAlignment}
        fontFamily={element.fontFamily}
        fontSize={element.fontSize}
        scale={scale}
        arrangingType={element.arrangingType}
        isRoot
      />

      {renderedNodes.map(entry => (
        <div key={entry.node.id}>
          <TopicNodeBox
            x={entry.centerX - entry.width / 2}
            y={entry.centerY - entry.height / 2}
            width={entry.width}
            height={entry.height}
            title={entry.node.title}
            textLines={entry.node.textLines}
            fillColor={entry.node.fillColor}
            strokeColor={entry.node.strokeColor}
            textColor={entry.node.textColor}
            textAlignment={entry.node.textAlignment}
            fontFamily={entry.node.fontFamily}
            fontSize={entry.node.fontSize}
            scale={scale}
            level={entry.level}
            arrangingType={entry.node.arrangingType}
          />
          {entry.hasChildren && (
            <button
              type='button'
              onClick={() => toggleNodeExpanded(entry.nodeId)}
              style={{
                position: 'absolute',
                left: (
                  layoutMode === 'vertical'
                    ? entry.centerX - 7
                    : (entry.centerX >= entry.parentCenterX
                      ? entry.centerX + entry.width / 2 - 14
                      : entry.centerX - entry.width / 2)
                ) * scale,
                top: (
                  layoutMode === 'vertical'
                    ? entry.centerY + entry.height / 2 - 14
                    : entry.centerY - 7
                ) * scale,
                width: 14 * scale,
                height: 14 * scale,
                borderRadius: '50%',
                border: `${1.5 * scale}px solid #ffffff`,
                backgroundColor: '#95aad8',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#ffffff',
                boxSizing: 'border-box',
                cursor: 'pointer',
                pointerEvents: 'auto',
                zIndex: 20,
                padding: 0
              }}
              aria-label={entry.expanded ? '折叠子节点' : '展开子节点'}
            >
              <span
                style={{
                  position: 'relative',
                  display: 'block',
                  width: 8 * scale,
                  height: 2 * scale,
                  borderRadius: 1 * scale,
                  backgroundColor: '#ffffff'
                }}
              >
                {!entry.expanded && (
                  <span
                    style={{
                      position: 'absolute',
                      left: (8 * scale - 2 * scale) / 2,
                      top: (2 * scale - 8 * scale) / 2,
                      width: 2 * scale,
                      height: 8 * scale,
                      borderRadius: 1 * scale,
                      backgroundColor: '#ffffff'
                    }}
                  />
                )}
              </span>
            </button>
          )}
        </div>
      ))}
    </div>
  )
}

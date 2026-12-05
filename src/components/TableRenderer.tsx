import type { CSSProperties } from 'react'
import type { TableElement, TextLine, TextRun } from '../types'
import { buildFontFamily, getSyntheticBoldLetterSpacingPx } from '../text/font-utils'
import { convertSeewoLineSpacingToFontMultiplier, resolveWpfRenderingFontLineSpacing } from '../text/line-spacing'
import { sliceLineRunsByLineProperties } from './slide-renderer/text-layout-utils'
import { buildTextGradient, getShadowStyle, getTextStrokeStyle } from './slide-renderer/text-style-utils'
import { renderEmojiText } from '../text/emoji-text'

interface TableRendererProps {
  element: TableElement
  scale: number
  resourceMap?: Record<string, string>
}

function getTextAlign(value: string | undefined): CSSProperties['textAlign'] {
  if (value === 'Center') return 'center'
  if (value === 'Right') return 'right'
  return 'left'
}

function getRunColor(run: TextRun): string {
  if (run.opacity === undefined) return run.color
  const opacity = Math.min(1, Math.max(0, run.opacity))
  if (run.color.startsWith('rgba(')) {
    return run.color.replace(
      /,\s*([0-9.]+)\)$/,
      (_, alpha) => `, ${(parseFloat(alpha) * opacity).toFixed(2)})`
    )
  }
  if (run.color.startsWith('rgb(')) {
    return run.color.replace('rgb(', 'rgba(').replace(')', `, ${opacity.toFixed(2)})`)
  }
  if (run.color.startsWith('#') && run.color.length === 7) {
    const r = parseInt(run.color.slice(1, 3), 16)
    const g = parseInt(run.color.slice(3, 5), 16)
    const b = parseInt(run.color.slice(5, 7), 16)
    return `rgba(${r}, ${g}, ${b}, ${opacity.toFixed(2)})`
  }
  return run.color
}

function getCellMaxRun(line: TextLine): TextRun | undefined {
  return line.textRuns.reduce(
    (max, run) => (run.fontSize > max.fontSize ? run : max),
    line.textRuns[0]
  )
}

function getCellLineHeight(line: TextLine, scale: number): number | null {
  if (line.fixedLineSpacing && line.fixedLineSpacing > 0) {
    return line.fixedLineSpacing * scale
  }
  const maxRun = getCellMaxRun(line)
  if (!maxRun) return null
  const multiplier = convertSeewoLineSpacingToFontMultiplier(line.lineSpacing, maxRun)
  return multiplier ? maxRun.fontSize * scale * multiplier : null
}

function renderCellImageBrush(
  cell: TableElement['rows'][number][number],
  scale: number,
  resourceMap?: Record<string, string>
) {
  const brush = cell.backgroundBrush
  if (!brush || brush.type !== 'image') return null
  const url = resourceMap?.[brush.sourceId]
  if (!url) return null

  // 官方 ImageBrush：Viewport 指定填充矩形（相对单元格包围盒），Stretch=Fill 把
  // Viewbox 内容拉伸铺满该矩形。viewport 可能超出单元格（如 -0.5588 起点、
  // 1.55963 宽），因此外层必须 overflow:hidden 裁切。语料中 66 个非默认
  // viewport 全部是相对单位，Viewbox 均为整图，其余按默认铺满处理。
  const viewport = brush.viewport
  const relative = brush.viewportUnits !== 'Absolute'
  const unit = (value: number) => (relative ? `${value * 100}%` : `${value * scale}px`)

  return (
    <div
      aria-hidden
      style={{
        position: 'absolute',
        inset: 0,
        overflow: 'hidden',
        pointerEvents: 'none'
      }}
    >
      <div
        style={{
          position: 'absolute',
          left: viewport ? unit(viewport.x) : 0,
          top: viewport ? unit(viewport.y) : 0,
          width: viewport ? unit(viewport.width) : '100%',
          height: viewport ? unit(viewport.height) : '100%',
          backgroundImage: `url("${url}")`,
          backgroundSize: '100% 100%',
          backgroundRepeat: 'no-repeat',
          opacity: brush.opacity ?? 1
        }}
      />
    </div>
  )
}

function renderCellContent(
  element: TableElement,
  rowIndex: number,
  cellIndex: number,
  scale: number,
  insets: { left: number; right: number; top: number; bottom: number }
) {
  const cell = element.rows[rowIndex][cellIndex]
  // 官方单元格的文本区在固定行高内垂直居中，内容超高时向上下两侧溢出。
  // 若让内容参与 <td> 流式布局，CSS 表格行会被内容撑高，文字整体下沉。
  // 因此内容绝对定位，行高始终等于 XML 保存的 Height。
  const contentStyle: CSSProperties = {
    position: 'absolute',
    left: insets.left,
    right: insets.right
  }
  if (cell.verticalAlignment === 'Top') {
    contentStyle.top = insets.top
  } else if (cell.verticalAlignment === 'Bottom') {
    contentStyle.bottom = insets.bottom
  } else {
    contentStyle.top = insets.top
    contentStyle.bottom = insets.bottom
    contentStyle.display = 'flex'
    contentStyle.flexDirection = 'column'
    contentStyle.justifyContent = 'center'
  }
  return (
    <div style={contentStyle}>
      {cell.textLines.map((line, lineIndex) => {
        // 单元格 LineProperty 记录了官方换行位置；按它切片才能与官方一致地多行显示。
        const visualLines = sliceLineRunsByLineProperties(line.textRuns, line.lines)
        const isMultiLine = visualLines.length > 1
        const lineHeightPx = getCellLineHeight(line, scale)
        // 表格单元格里字号较大而固定行距较小，Chromium 会用 block 自身的 strut
        // 与行内字形共同撑高行盒（实测每行多出约 8px）。显式指定高度并让 strut
        // 使用该行最大字号 run 的字体，行高才能与官方一致。
        const maxRun = getCellMaxRun(line)
        const lineBoxStyle: CSSProperties = maxRun
          ? {
              fontFamily: buildFontFamily(maxRun.fontFamily),
              fontSize: maxRun.fontSize * scale
            }
          : {}
        if (lineHeightPx !== null) {
          lineBoxStyle.height = lineHeightPx
          lineBoxStyle.lineHeight = `${lineHeightPx}px`
          // 与文本框一致：官方把字形框下移 0.8 × RenderLineSpace，Chromium 只均分，
          // 因此字形整体比官方高 0.3 × RenderLineSpace，需要下移（不改行盒占位）。
          const maxFontLineHeight = maxRun
            ? maxRun.fontSize * scale * resolveWpfRenderingFontLineSpacing(maxRun.fontFamily)
            : 0
          const renderLineSpace = lineHeightPx - maxFontLineHeight
          if (renderLineSpace > 0) {
            lineBoxStyle.position = 'relative'
            lineBoxStyle.top = 0.3 * renderLineSpace
          }
        } else {
          lineBoxStyle.lineHeight = '1.2'
        }
        return (
          <div
            key={`${lineIndex}`}
            style={{
              textAlign: getTextAlign(line.textAlignment)
            }}
          >
            {visualLines.map((visualLine, visualIndex) => (
              <div
                key={`${lineIndex}-${visualIndex}`}
                style={{
                  // 每行都必须是 block：若用 inline，外层行盒会叠加行内盒的
                  // 垂直对齐额外高度（实测每行多出约 8px），表格正文因此逐行下沉。
                  // height 再锁定一次，避免行内字体度量把行盒撑高、逐行累积偏移。
                  ...lineBoxStyle,
                  display: 'block',
                  whiteSpace: isMultiLine ? 'pre' : 'normal'
                }}
              >
                {visualLine.runs.map((run, runIndex) => {
                  const gradient = buildTextGradient(run)
                  const stroke = getTextStrokeStyle(run, scale)
                  return (
                    <span
                      key={`${lineIndex}-${visualIndex}-${runIndex}`}
                      style={{
                        fontFamily: buildFontFamily(run.fontFamily),
                        fontSize: run.fontSize * scale,
                        fontStyle: run.fontStyle,
                        fontWeight: run.fontWeight,
                        letterSpacing: getSyntheticBoldLetterSpacingPx(run.fontFamily, run.fontWeight, run.fontSize * scale),
                        color: gradient ? 'transparent' : getRunColor(run),
                        backgroundImage: gradient,
                        backgroundClip: gradient ? 'text' : undefined,
                        WebkitBackgroundClip: gradient ? 'text' : undefined,
                        WebkitTextFillColor: gradient ? 'transparent' : undefined,
                        textDecoration: run.decoration === 'Underline' ? 'underline' : 'none',
                        textShadow: getShadowStyle(run, scale),
                        WebkitTextStrokeWidth: stroke.WebkitTextStrokeWidth,
                        WebkitTextStrokeColor: stroke.WebkitTextStrokeColor,
                        whiteSpace: isMultiLine ? 'pre' : 'normal'
                      }}
                    >
                      {renderEmojiText(run.text)}
                    </span>
                  )
                })}
              </div>
            ))}
          </div>
        )
      })}
    </div>
  )
}

/**
 * 表格元素渲染器
 */
/**
 * 表格网格线：官方把 1px 边框居中画在整数边界上，栅格化后左右两列各占 50%
 * （#ADADAD 与白色混合成 214）。Chromium 的 CSS 边框会吸附到整数像素，只画出一列
 * 实心 173。因此改用 SVG 在精确边界处画居中描边，由抗锯齿产生同样的半像素覆盖。
 */
function TableGrid({ element, scale, widthPx, heightPx }: {
  element: TableElement; scale: number; widthPx: number; heightPx: number
}) {
  const totalColumnWidth = element.columnWidths.reduce((sum, width) => sum + width, 0)
  const totalRowHeight = element.rowHeights.reduce((sum, height) => sum + Math.max(0, height), 0)
  if (element.strokeThickness <= 0 || totalColumnWidth <= 0 || totalRowHeight <= 0) return null

  const columnCount = element.columnWidths.length
  const rowCount = element.rows.length
  const colX: number[] = [0]
  let columnAcc = 0
  for (const width of element.columnWidths) {
    columnAcc += width
    colX.push(columnAcc / totalColumnWidth * widthPx)
  }
  const rowY: number[] = [0]
  let rowAcc = 0
  for (const height of element.rowHeights) {
    rowAcc += Math.max(0, height)
    rowY.push(rowAcc / totalRowHeight * heightPx)
  }
  // 最后一条边界贴齐元素右/下边缘，避免累计误差。
  colX[colX.length - 1] = widthPx
  rowY[rowY.length - 1] = heightPx

  // 合并单元格内部不画线：把每个网格位置标记为所属锚点单元格。
  const owners: (string | null)[][] = Array.from({ length: rowCount }, () => new Array(columnCount).fill(null))
  element.rows.forEach((row, rowIndex) => {
    let column = 0
    row.forEach((cell, cellIndex) => {
      while (column < columnCount && owners[rowIndex][column] !== null) column++
      if (column >= columnCount) return
      const id = `${rowIndex}-${cellIndex}`
      const rowSpan = Math.max(1, cell.rowSpan || 1)
      const columnSpan = Math.max(1, cell.columnSpan || 1)
      for (let r = rowIndex; r < Math.min(rowCount, rowIndex + rowSpan); r++) {
        for (let c = column; c < Math.min(columnCount, column + columnSpan); c++) {
          if (owners[r][c] === null) owners[r][c] = id
        }
      }
      column += columnSpan
    })
  })

  const strokeWidth = Math.max(1, element.strokeThickness * scale)
  const segments: string[] = []
  // 外框四边。
  segments.push(`M${colX[0]} ${rowY[0]}H${colX[columnCount]}V${rowY[rowCount]}H${colX[0]}Z`)
  for (let boundary = 1; boundary < columnCount; boundary++) {
    for (let r = 0; r < rowCount; r++) {
      if (owners[r][boundary - 1] === owners[r][boundary]) continue
      const x = colX[boundary]
      segments.push(`M${x} ${rowY[r]}V${rowY[r + 1]}`)
    }
  }
  for (let boundary = 1; boundary < rowCount; boundary++) {
    for (let c = 0; c < columnCount; c++) {
      if (owners[boundary - 1][c] === owners[boundary][c]) continue
      const y = rowY[boundary]
      segments.push(`M${colX[c]} ${y}H${colX[c + 1]}`)
    }
  }

  return (
    <svg aria-hidden width={widthPx} height={heightPx} viewBox={`0 0 ${widthPx} ${heightPx}`}
      style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', pointerEvents: 'none' }}>
      <path d={segments.join('')} fill="none" stroke={element.strokeColor} strokeWidth={strokeWidth} />
    </svg>
  )
}

export function TableRenderer({ element, scale, resourceMap }: TableRendererProps) {
  const totalColumnWidth = element.columnWidths.reduce((sum, width) => sum + width, 0)

  // 官方 TableCell 构造函数：CellEditor.Margin = (hPadding/2, vPadding/2, hPadding/2, vPadding/2)
  // 单元格若带 TableCellTextMarginExtension，则直接使用其 TextMargin 覆盖
  const hPadding = (element.cellHPadding || 24) / 2 * scale
  const vPadding = (element.cellVPadding || 24) / 2 * scale

  return (
    <div
      style={{
        position: 'absolute',
        left: element.x * scale,
        top: element.y * scale,
        width: element.width * scale,
        minHeight: element.height * scale,
        height: element.height * scale,
        transform: element.rotation ? `rotate(${element.rotation}deg)` : undefined,
        transformOrigin: 'center center',
        overflow: 'visible'
      }}
    >
      <table
        style={{
          width: '100%',
          height: '100%',
          borderCollapse: 'collapse',
          tableLayout: 'fixed'
        }}
      >
        <colgroup>
          {element.columnWidths.map((width, index) => {
            const relativeWidth = totalColumnWidth > 0
              ? (width / totalColumnWidth) * 100
              : 100 / Math.max(1, element.columnWidths.length)
            return <col key={index} style={{ width: `${relativeWidth}%` }} />
          })}
        </colgroup>
        <tbody>
          {element.rows.map((row, rowIndex) => {
            const rowHeight = element.rowHeights[rowIndex]
            // 官方行斑马纹按“行索引”取 RowSkins（首行由 HeaderFill 覆盖），
            // 而不是从数据行重新从第 0 个配色开始。
            const rowFillColor = rowIndex === 0
              ? element.headerFillColor
              : element.rowFillColors.length > 0
                ? element.rowFillColors[rowIndex % element.rowFillColors.length]
                : undefined

            return (
              <tr key={rowIndex} style={rowHeight > 0 ? { height: rowHeight * scale } : undefined}>
                {row.map((cell, cellIndex) => {
                  if (cell.hMerged || cell.vMerged) return null
                  const cellBg = cell.background || rowFillColor

                  return (
                    <td
                      key={cellIndex}
                      rowSpan={cell.rowSpan}
                      colSpan={cell.columnSpan}
                      style={{
                        position: 'relative',
                        border: `${Math.max(1, element.strokeThickness * scale)}px solid transparent`,
                        padding: 0,
                        backgroundColor: cellBg,
                        whiteSpace: 'nowrap'
                      }}
                    >
                      {renderCellImageBrush(cell, scale, resourceMap)}
                      {renderCellContent(element, rowIndex, cellIndex, scale, {
                        left: cell.textMargin ? cell.textMargin.left * scale : hPadding,
                        right: cell.textMargin ? cell.textMargin.right * scale : hPadding,
                        top: cell.textMargin ? cell.textMargin.top * scale : vPadding,
                        bottom: cell.textMargin ? cell.textMargin.bottom * scale : vPadding
                      })}
                    </td>
                  )
                })}
              </tr>
            )
          })}
        </tbody>
      </table>
      <TableGrid element={element} scale={scale} widthPx={element.width * scale} heightPx={element.height * scale} />
    </div>
  )
}

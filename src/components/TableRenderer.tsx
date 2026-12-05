import type { CSSProperties } from 'react'
import type { TableElement, TextLine, TextRun } from '../types'
import { buildFontFamily } from '../text/font-utils'
import { convertSeewoLineSpacingToFontMultiplier } from '../text/line-spacing'
import { sliceLineRunsByLineProperties } from './slide-renderer/text-layout-utils'
import { buildTextGradient, getShadowStyle, getTextStrokeStyle } from './slide-renderer/text-style-utils'

interface TableRendererProps {
  element: TableElement
  scale: number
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

function getCellLineHeight(line: TextLine, scale: number): number | null {
  if (line.fixedLineSpacing && line.fixedLineSpacing > 0) {
    return line.fixedLineSpacing * scale
  }
  const maxRun = line.textRuns.reduce(
    (max, run) => (run.fontSize > max.fontSize ? run : max),
    line.textRuns[0]
  )
  if (!maxRun) return null
  const multiplier = convertSeewoLineSpacingToFontMultiplier(line.lineSpacing, maxRun)
  return multiplier ? maxRun.fontSize * scale * multiplier : null
}

function renderCellContent(element: TableElement, rowIndex: number, cellIndex: number, scale: number) {
  const cell = element.rows[rowIndex][cellIndex]
  return (
    <div>
      {cell.textLines.map((line, lineIndex) => {
        // 单元格 LineProperty 记录了官方换行位置；按它切片才能与官方一致地多行显示。
        const visualLines = sliceLineRunsByLineProperties(line.textRuns, line.lines)
        const isMultiLine = visualLines.length > 1
        const lineHeightPx = getCellLineHeight(line, scale)
        return (
          <div
            key={`${lineIndex}`}
            style={{
              marginBottom: lineIndex === cell.textLines.length - 1 ? 0 : 2 * scale,
              textAlign: getTextAlign(line.textAlignment)
            }}
          >
            {visualLines.map((visualLine, visualIndex) => (
              <div
                key={`${lineIndex}-${visualIndex}`}
                style={{
                  display: isMultiLine ? 'block' : 'inline',
                  lineHeight: lineHeightPx ? `${lineHeightPx}px` : '1.2',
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
                      {run.text}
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
export function TableRenderer({ element, scale }: TableRendererProps) {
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
                  const vertAlign = cell.verticalAlignment === 'Top'
                    ? 'top'
                    : cell.verticalAlignment === 'Bottom'
                      ? 'bottom'
                      : 'middle'
                  const cellPadding = cell.textMargin
                    ? `${cell.textMargin.top * scale}px ${cell.textMargin.right * scale}px ${cell.textMargin.bottom * scale}px ${cell.textMargin.left * scale}px`
                    : `${vPadding}px ${hPadding}px`

                  return (
                    <td
                      key={cellIndex}
                      rowSpan={cell.rowSpan}
                      colSpan={cell.columnSpan}
                      style={{
                        border: `${Math.max(1, element.strokeThickness * scale)}px solid ${element.strokeColor}`,
                        padding: cellPadding,
                        backgroundColor: cellBg,
                        verticalAlign: vertAlign,
                        whiteSpace: 'nowrap'
                      }}
                    >
                      {renderCellContent(element, rowIndex, cellIndex, scale)}
                    </td>
                  )
                })}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

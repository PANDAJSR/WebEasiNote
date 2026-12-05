import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import type { CSSProperties } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import type { TextLine, TextRun } from '../../enbx/parser'
import { buildFontFamily } from '../../text/font-utils'
import { convertSeewoLineSpacingToFontMultiplier } from '../../text/line-spacing'
import type { TextSelectionRange } from '../text-style-commands'

interface EditableTextOverlayProps {
  textLines: TextLine[]
  rotation?: number
  arrangingType?: 'Horizontal' | 'Vertical'
  onCommit: (nextTextLines: TextLine[]) => void
  onCancel: () => void
  onLiveChange?: (nextTextLines: TextLine[]) => void
  onSelectionChange?: (range: TextSelectionRange | null) => void
  externalSelectionRange?: TextSelectionRange | null
}

interface TextSegment {
  text: string
  styleKey: string
}

const BLOCK_LINE_TAGS = new Set(['DIV', 'P', 'LI'])

const defaultRunTemplate: TextRun = {
  text: '',
  fontFamily: 'Arial',
  fontSize: 16,
  fontStyle: 'normal',
  fontWeight: 'normal',
  color: '#000000'
}

function getLineHeight(line: TextLine): string {
  if (line.fixedLineSpacing && line.fixedLineSpacing > 0) {
    return `${line.fixedLineSpacing}px`
  }
  const maxRun = line.textRuns.reduce(
    (max, run) => (run.fontSize > max.fontSize ? run : max),
    line.textRuns[0]
  )
  if (!maxRun) return 'normal'
  const multiplier = convertSeewoLineSpacingToFontMultiplier(line.lineSpacing, maxRun)
  if (multiplier) return `${maxRun.fontSize * multiplier}px`
  return 'normal'
}

function cloneRunTemplate(run?: TextRun): TextRun {
  return {
    ...(run || defaultRunTemplate),
    text: ''
  }
}

function extractTextRunsFromLineNode(
  lineNode: Node,
  fallbackStyleKey: string
): TextSegment[] {
  const segments: TextSegment[] = []

  const pushSegment = (text: string, styleKey: string) => {
    const sanitizedText = text.replace(/\u200b/g, '')
    if (!sanitizedText) return
    const previous = segments[segments.length - 1]
    if (previous && previous.styleKey === styleKey) {
      previous.text += sanitizedText
      return
    }
    segments.push({ text: sanitizedText, styleKey })
  }

  const walk = (node: Node, activeStyleKey: string) => {
    if (node.nodeType === Node.TEXT_NODE) {
      pushSegment(node.textContent || '', activeStyleKey)
      return
    }

    if (node.nodeType !== Node.ELEMENT_NODE) return
    const element = node as HTMLElement
    if (element.tagName === 'BR') {
      pushSegment('\n', activeStyleKey)
      return
    }

    // contentEditable 在换行编辑后可能出现嵌套块级节点，跳过它们可避免跨行文本重复采集
    if (element !== lineNode && BLOCK_LINE_TAGS.has(element.tagName)) {
      return
    }

    const nextStyleKey = element.dataset.styleKey || activeStyleKey
    Array.from(element.childNodes).forEach(child => walk(child, nextStyleKey))
  }

  walk(lineNode, fallbackStyleKey)
  return segments
}

function buildEditableTextLines(root: HTMLDivElement, sourceLines: TextLine[]): TextLine[] {
  const styleTemplateMap = new Map<string, TextRun>()
  sourceLines.forEach((line, lineIndex) => {
    line.textRuns.forEach((run, runIndex) => {
      styleTemplateMap.set(`${lineIndex}-${runIndex}`, run)
    })
  })

  const fallbackLine = sourceLines[0] || {
    textRuns: [defaultRunTemplate],
    textAlignment: 'Left' as const,
    textMarker: 'None'
  }
  const childLineNodes = Array.from(root.children)
  const lineNodes: Node[] = childLineNodes.length > 0
    ? childLineNodes
    : [root]

  const nextLines: TextLine[] = []
  lineNodes.forEach((lineNode, lineIndex) => {
    const sourceLine = sourceLines[Math.min(lineIndex, Math.max(sourceLines.length - 1, 0))] || fallbackLine
    const fallbackStyleKey = `${Math.min(lineIndex, Math.max(sourceLines.length - 1, 0))}-0`
    const sourceSegments = extractTextRunsFromLineNode(lineNode, fallbackStyleKey)

    const segments = sourceSegments.length > 0
      ? sourceSegments
      : [{ text: '', styleKey: fallbackStyleKey }]

    const expandedByLineBreak: TextSegment[][] = [[]]
    segments.forEach(segment => {
      const parts = segment.text.split('\n')
      parts.forEach((part, index) => {
        const currentLine = expandedByLineBreak[expandedByLineBreak.length - 1]
        if (part) {
          currentLine.push({ text: part, styleKey: segment.styleKey })
        }
        if (index < parts.length - 1) {
          expandedByLineBreak.push([])
        }
      })
    })

    expandedByLineBreak.forEach(lineSegments => {
      const textRuns = lineSegments.map(segment => {
        const sourceRun = styleTemplateMap.get(segment.styleKey)
          || sourceLine.textRuns[0]
          || fallbackLine.textRuns[0]
          || defaultRunTemplate
        return {
          ...cloneRunTemplate(sourceRun),
          text: segment.text
        }
      })

      nextLines.push({
        ...sourceLine,
        textRuns: textRuns.length > 0 ? textRuns : [cloneRunTemplate(sourceLine.textRuns[0] || fallbackLine.textRuns[0])]
      })
    })
  })

  if (nextLines.length === 0) {
    return [{
      ...fallbackLine,
      textRuns: [cloneRunTemplate(fallbackLine.textRuns[0])]
    }]
  }

  return nextLines
}

export function EditableTextOverlay({
  textLines,
  rotation = 0,
  arrangingType = 'Horizontal',
  onCommit,
  onCancel,
  onLiveChange,
  onSelectionChange,
  externalSelectionRange
}: EditableTextOverlayProps) {
  const editorRef = useRef<HTMLDivElement | null>(null)
  const hasCommittedRef = useRef(false)
  const suppressSelectionSyncRef = useRef(false)

  const containerStyle: CSSProperties = useMemo(() => {
    return {
      position: 'absolute',
      left: 0,
      top: 0,
      width: '100%',
      height: '100%',
      pointerEvents: 'auto',
      cursor: 'text',
      zIndex: 30,
      overflow: 'hidden',
      boxSizing: 'border-box',
      padding: '10px',
      backgroundColor: 'transparent',
      writingMode: arrangingType === 'Vertical' ? 'vertical-rl' : 'horizontal-tb',
      transform: rotation ? `rotate(${rotation}deg)` : undefined,
      transformOrigin: 'center center'
    }
  }, [arrangingType, rotation])

  useEffect(() => {
    const editor = editorRef.current
    if (!editor) return
    editor.focus()
    const selection = window.getSelection()
    if (!selection) return
    const range = document.createRange()
    range.selectNodeContents(editor)
    range.collapse(false)
    selection.removeAllRanges()
    selection.addRange(range)
  }, [])

  useEffect(() => {
    const editor = editorRef.current
    if (!editor || !onSelectionChange) return

    const emitRange = () => {
      if (suppressSelectionSyncRef.current) return
      const nextRange = resolveSelectionRange(editor)
      if (!nextRange) return
      onSelectionChange(nextRange)
    }

    document.addEventListener('selectionchange', emitRange)
    emitRange()
    return () => {
      document.removeEventListener('selectionchange', emitRange)
    }
  }, [onSelectionChange])

  useLayoutEffect(() => {
    const editor = editorRef.current
    if (!editor || !externalSelectionRange) return
    const restored = applySelectionRange(editor, externalSelectionRange)
    if (!restored) return
    suppressSelectionSyncRef.current = true
    onSelectionChange?.(externalSelectionRange)
    requestAnimationFrame(() => {
      suppressSelectionSyncRef.current = false
    })
  }, [externalSelectionRange, onSelectionChange, textLines])

  const commit = () => {
    if (hasCommittedRef.current) return
    const editor = editorRef.current
    if (!editor) return
    hasCommittedRef.current = true
    const nextTextLines = buildEditableTextLines(editor, textLines)
    onCommit(nextTextLines)
  }

  const handleBlur = () => {
    commit()
  }

  const handleInput = () => {
    const editor = editorRef.current
    if (!editor || !onLiveChange) return
    const nextTextLines = buildEditableTextLines(editor, textLines)
    onLiveChange(nextTextLines)
    const nextRange = resolveSelectionRange(editor)
    if (!nextRange) return
    onSelectionChange?.(nextRange)
  }

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      hasCommittedRef.current = true
      onCancel()
      return
    }
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault()
      commit()
    }
  }

  return (
    <div
      style={containerStyle}
      onMouseDown={event => {
        event.stopPropagation()
      }}
      onDoubleClick={event => {
        event.stopPropagation()
      }}
      onClick={event => {
        event.stopPropagation()
      }}
    >
      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        spellCheck={false}
        onBlur={handleBlur}
        onInput={handleInput}
        onKeyDown={handleKeyDown}
        onMouseUp={() => {
          const editor = editorRef.current
          if (!editor) return
          const nextRange = resolveSelectionRange(editor)
          if (!nextRange) return
          onSelectionChange?.(nextRange)
        }}
        onKeyUp={() => {
          const editor = editorRef.current
          if (!editor) return
          const nextRange = resolveSelectionRange(editor)
          if (!nextRange) return
          onSelectionChange?.(nextRange)
        }}
        style={{
          width: '100%',
          minHeight: '100%',
          outline: 'none',
          userSelect: 'text',
          WebkitUserSelect: 'text'
        }}
      >
        {textLines.map((line, lineIndex) => {
          const alignment = (line.textAlignment || 'Left').toLowerCase() as 'left' | 'center' | 'right'
          return (
            <div
              key={lineIndex}
              style={{
                textAlign: alignment,
                lineHeight: getLineHeight(line),
                direction: line.direction === 'RightToLeft' ? 'rtl' : 'ltr',
                marginTop: line.spaceBefore || 0,
                marginBottom: line.spaceAfter || 0,
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                textIndent: line.indentType === 'FirstLine' && (line.indent || 0) !== 0
                  ? `${line.indent || 0}px`
                  : undefined,
                paddingLeft: line.marginLeft || 0
              }}
            >
              {(line.textRuns.length > 0 ? line.textRuns : [defaultRunTemplate]).map((run, runIndex) => (
                <span
                  key={runIndex}
                  data-style-key={`${lineIndex}-${runIndex}`}
                  style={{
                    fontFamily: buildFontFamily(run.fontFamily),
                    fontSize: run.fontSize,
                    fontStyle: run.fontStyle,
                    fontWeight: run.fontWeight,
                    color: run.color,
                    textDecoration: run.decoration === 'Underline' ? 'underline' : 'none',
                    whiteSpace: 'inherit'
                  }}
                >
                  {run.text || (runIndex === 0 ? '\u200b' : '')}
                </span>
              ))}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function resolveSelectionRange(editor: HTMLDivElement): TextSelectionRange | null {
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) return null
  const range = selection.getRangeAt(0)
  if (!editor.contains(range.startContainer) || !editor.contains(range.endContainer)) return null

  const startRange = range.cloneRange()
  startRange.selectNodeContents(editor)
  startRange.setEnd(range.startContainer, range.startOffset)
  const start = sanitizeRangeText(startRange.toString()).length

  const endRange = range.cloneRange()
  endRange.selectNodeContents(editor)
  endRange.setEnd(range.endContainer, range.endOffset)
  const end = sanitizeRangeText(endRange.toString()).length

  return {
    start: Math.min(start, end),
    end: Math.max(start, end)
  }
}

function sanitizeRangeText(text: string): string {
  return text.replace(/\u200b/g, '').replace(/\r\n|\r|\n/g, '')
}

function applySelectionRange(editor: HTMLDivElement, range: TextSelectionRange): boolean {
  const selection = window.getSelection()
  if (!selection) return false

  const startPos = locateTextPosition(editor, range.start)
  const endPos = locateTextPosition(editor, range.end)
  if (!startPos || !endPos) return false

  const domRange = document.createRange()
  domRange.setStart(startPos.node, startPos.offset)
  domRange.setEnd(endPos.node, endPos.offset)
  selection.removeAllRanges()
  selection.addRange(domRange)
  return true
}

function locateTextPosition(
  editor: HTMLDivElement,
  targetOffset: number
): { node: Text; offset: number } | null {
  const textNodes = collectTextNodes(editor)
  if (textNodes.length === 0) return null

  let cursor = 0
  for (const node of textNodes) {
    const text = sanitizeRangeText(node.textContent || '')
    const length = text.length
    if (targetOffset <= cursor + length) {
      const localOffset = Math.max(0, Math.min(length, targetOffset - cursor))
      return {
        node,
        offset: localOffset
      }
    }
    cursor += length
  }

  const lastNode = textNodes[textNodes.length - 1]
  const lastLength = sanitizeRangeText(lastNode.textContent || '').length
  return {
    node: lastNode,
    offset: lastLength
  }
}

function collectTextNodes(root: HTMLElement): Text[] {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const nodes: Text[] = []
  let current = walker.nextNode()
  while (current) {
    nodes.push(current as Text)
    current = walker.nextNode()
  }
  return nodes
}

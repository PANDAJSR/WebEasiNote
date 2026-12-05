import JSZip from 'jszip'
import { extractTopLevelElementRawXml } from './slide-raw-xml'
import type {
  CoursewareMetadata,
  DocumentData,
  SlideData
} from '../types'
import { parseXML, getElementText, getDirectChildElement, getDirectChildText, parseColor } from './xml-utils'
import { parseSlideElements } from './slide-elements-parser'
import { parseSlideAnimations } from './slide-animations'
import { parseActivities } from './activities/activity-parser'

export type {
CoursewareMetadata,
DocumentData,
SlideData,
TextElement,
TextLine,
TextRun,
ShapeElement,
  PictureElement,
  VideoElement,
  AudioElement,
  FlashElement,
  TableElement,
  TopicElement,
  CylinderElement,
  ConeElement,
  CubeElement,
  GeometryElement,
  MathFormulaElement,
  ElementAnimation,
  TableCell,
  UnknownElement,
  SlideIssue,
SlideElement
} from '../types'
export { parseColor, formatDateTime } from './xml-utils'

/**
 * 解析ENBX文件（ZIP格式）
 */
export async function parseENBXFile(file: File, archive?: JSZip): Promise<CoursewareMetadata> {
  try {
    const zip = archive || await JSZip.loadAsync(file)
    
    // 读取 Board.xml 获取幻灯片列表
    const boardFile = zip.file('Board.xml')
    if (!boardFile) {
      throw new Error('无效的ENBX文件：缺少 Board.xml')
    }
    
    const boardXml = await boardFile.async('text')
    const boardData = parseXML(boardXml)
    
    // 读取 Document.xml 获取文档信息
    const docFile = zip.file('Document.xml')
    let docData: DocumentData | null = null
    if (docFile) {
      const docXml = await docFile.async('text')
      docData = parseXML(docXml) as DocumentData
    }
    
    // 获取幻灯片数量
    const slides = (boardData as { Slides?: { Item?: string | string[] } }).Slides?.Item || []
    const slideCount = Array.isArray(slides) ? slides.length : 1
    
    // 统计资源文件
    const resourceFiles: string[] = []
    zip.forEach((relativePath, zipEntry) => {
      if (relativePath.startsWith('Resources/') && !zipEntry.dir) {
        resourceFiles.push(relativePath)
      }
    })
    
    return {
      type: 'enbx',
      name: docData?.Name || file.name.replace('.enbx', ''),
      creator: docData?.Creator || '未知',
      appVersion: docData?.AppVersion || '未知',
      documentVersion: docData?.DocumentVersion || '1.0',
      modifiedDate: docData?.ModifiedDateTime || null,
      slideCount,
      resourceCount: resourceFiles.length,
      resources: resourceFiles,
      slideIds: Array.isArray(slides) ? slides : [slides],
      raw: {
        board: boardData,
        document: docData
      }
    }
  } catch (error) {
    throw new Error(`解析ENBX文件失败: ${(error as Error).message}`)
  }
}

/**
 * 解析已解压的课件文件夹
 */
export async function parseExtractedFolder(dirHandle: FileSystemDirectoryHandle): Promise<CoursewareMetadata> {
  try {
    const files: Record<string, File> = {}
    
    // 遍历文件夹内容
    for await (const entry of dirHandle.values()) {
      if (entry.kind === 'file') {
        const file = await entry.getFile()
        files[entry.name] = file
      }
    }
    
    // 读取 Board.xml
    if (!files['Board.xml']) {
      throw new Error('无效的课件文件夹：缺少 Board.xml')
    }
    
    const boardXml = await files['Board.xml'].text()
    const boardData = parseXML(boardXml)
    
    // 读取 Document.xml
    let docData: DocumentData | null = null
    if (files['Document.xml']) {
      const docXml = await files['Document.xml'].text()
      docData = parseXML(docXml) as DocumentData
    }
    
    // 获取幻灯片数量
    const slides = (boardData as { Slides?: { Item?: string | string[] } }).Slides?.Item || []
    const slideCount = Array.isArray(slides) ? slides.length : 1
    
    // 检查 Resources 文件夹
    let resourceCount = 0
    try {
      const resourcesHandle = await dirHandle.getDirectoryHandle('Resources')
      for await (const entry of resourcesHandle.values()) {
        if (entry.kind === 'file') {
          resourceCount++
        }
      }
    } catch {
      // Resources 文件夹可能不存在
    }
    
    // 检查 Slides 文件夹
    const slideFiles: string[] = []
    try {
      const slidesHandle = await dirHandle.getDirectoryHandle('Slides')
      for await (const entry of slidesHandle.values()) {
        if (entry.kind === 'file' && entry.name.startsWith('Slide_')) {
          slideFiles.push(entry.name)
        }
      }
    } catch {
      // Slides 文件夹可能不存在
    }
    
    return {
      type: 'folder',
      name: docData?.Name || dirHandle.name,
      creator: docData?.Creator || '未知',
      appVersion: docData?.AppVersion || '未知',
      documentVersion: docData?.DocumentVersion || '1.0',
      modifiedDate: docData?.ModifiedDateTime || null,
      slideCount,
      resourceCount,
      slideFiles,
      slideIds: Array.isArray(slides) ? slides : [slides],
      raw: {
        board: boardData,
        document: docData
      }
    }
  } catch (error) {
    throw new Error(`解析文件夹失败: ${(error as Error).message}`)
  }
}

/**
 * 从ENBX文件加载幻灯片数据
 */
export async function loadSlidesFromENBX(file: File, archive?: JSZip): Promise<SlideData[]> {
  const zip = archive || await JSZip.loadAsync(file)
  const slides: SlideData[] = []
  
  // 获取所有 Slide_*.xml 文件
  const slideFiles: string[] = []
  zip.forEach((relativePath) => {
    if (relativePath.startsWith('Slides/Slide_') && relativePath.endsWith('.xml')) {
      slideFiles.push(relativePath)
    }
  })
  
  // 按文件名数值排序
  slideFiles.sort((a, b) => {
    const numA = parseInt(a.match(/Slide_(\d+)\.xml/)?.[1] || '0', 10)
    const numB = parseInt(b.match(/Slide_(\d+)\.xml/)?.[1] || '0', 10)
    return numA - numB
  })
  
  for (const slidePath of slideFiles) {
    const slideFile = zip.file(slidePath)
    if (!slideFile) continue
    
    const slideXml = await slideFile.async('text')
    const slideData = parseSlideXML(slideXml)
    const thumbnailFile = zip.file(slidePath.replace('Slides/', 'SlideThumbnails/').replace('.xml', '.png'))
    if (thumbnailFile) {
      slideData.thumbnail = `data:image/png;base64,${await thumbnailFile.async('base64')}`
    }
    slides.push(slideData)
    await new Promise(resolve => setTimeout(resolve, 0))
  }
  
  return slides
}

/**
 * 从文件夹加载幻灯片数据
 */
export async function loadSlidesFromFolder(dirHandle: FileSystemDirectoryHandle): Promise<SlideData[]> {
  const slides: SlideData[] = []
  let thumbnails: FileSystemDirectoryHandle | undefined
  try {
    thumbnails = await dirHandle.getDirectoryHandle('SlideThumbnails')
  } catch {
    // 旧课件可能没有内嵌预览。
  }
  
  try {
    const slidesHandle = await dirHandle.getDirectoryHandle('Slides')
    const slideFiles: string[] = []
    
    for await (const entry of slidesHandle.values()) {
      if (entry.kind === 'file' && entry.name.startsWith('Slide_') && entry.name.endsWith('.xml')) {
        slideFiles.push(entry.name)
      }
    }
    
  // 按文件名数值排序
  slideFiles.sort((a, b) => {
    const numA = parseInt(a.match(/Slide_(\d+)\.xml/)?.[1] || '0', 10)
    const numB = parseInt(b.match(/Slide_(\d+)\.xml/)?.[1] || '0', 10)
    return numA - numB
  })
    
    for (const slideName of slideFiles) {
      const fileHandle = await slidesHandle.getFileHandle(slideName)
      const file = await fileHandle.getFile()
      const slideXml = await file.text()
      const slideData = parseSlideXML(slideXml)
      if (thumbnails) {
        try {
          const handle = await thumbnails.getFileHandle(slideName.replace('.xml', '.png'))
          const bytes = new Uint8Array(await (await handle.getFile()).arrayBuffer())
          const parts: string[] = []
          for (let i = 0; i < bytes.length; i += 8192) {
            parts.push(String.fromCharCode(...bytes.subarray(i, i + 8192)))
          }
          slideData.thumbnail = `data:image/png;base64,${btoa(parts.join(''))}`
        } catch {
          // 缺失或损坏的预览回退到页码，不挂载正文。
        }
      }
      slides.push(slideData)
      await new Promise(resolve => setTimeout(resolve, 0))
    }
  } catch {
    // Slides 文件夹可能不存在
  }
  
  return slides
}

export function parseSlideXML(xmlString: string): SlideData {
  const parser = new DOMParser()
  const xmlDoc = parser.parseFromString(xmlString, 'text/xml')
  
  const slideElement = xmlDoc.documentElement
  
  // 解析基本属性
  const id = getElementText(slideElement, 'Id') || 'unknown'
  // PPTX 导入的个别页面会把尺寸序列化成 "NaN"，此时回落到标准 1280×720。
  const parseDimension = (raw: string | null | undefined, fallback: number): number => {
    const parsed = parseFloat(raw ?? '')
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
  }
  const width = parseDimension(getElementText(slideElement, 'Width'), 1280)
  const height = parseDimension(getElementText(slideElement, 'Height'), 720)
  const transitionKey = (getElementText(slideElement, 'TransitionKey') || 'None').trim()
  const durationTicks = parseInt(getElementText(slideElement, 'Duration') || '0', 10)
  const transitionDurationMs = Number.isFinite(durationTicks) && durationTicks > 0
    ? Math.max(0, Math.round(durationTicks / 10000))
    : 0
  const {
    animationOrders,
    animations
  } = parseSlideAnimations(slideElement)
  
  // 解析背景色或背景图片
  const backgroundElement = getDirectChildElement(slideElement, 'Background')
  let backgroundColor = '#ffffff'
  let backgroundImage: string | undefined
  
  if (backgroundElement) {
    // 先检查是否有直属 ColorBrush
    const colorBrush = getDirectChildText(backgroundElement, 'ColorBrush')
    if (colorBrush) {
      backgroundColor = parseColor(colorBrush)
    }
    
    // 检查是否有直属 ImageBrush
    const imageBrush = getDirectChildElement(backgroundElement, 'ImageBrush')
    if (imageBrush) {
      const source = getDirectChildText(imageBrush, 'Source')
      if (source) {
        backgroundImage = source.replace('id://', '')
      }
    }
  }
  
  // 解析元素
  let elements: SlideData['elements'] = []
  let issues: SlideData['issues'] = []
  const elementsNode = slideElement.querySelector('Elements')
  if (elementsNode) {
    const topLevelNodes = Array.from(elementsNode.children)
    const rawXmlByIndex = extractTopLevelElementRawXml(xmlString)
    const elementTypeCounts = topLevelNodes.reduce((acc, node) => {
      const tagName = node.tagName
      acc[tagName] = (acc[tagName] || 0) + 1
      return acc
    }, {} as Record<string, number>)
    
    console.log(`[Slide ${id}] 发现元素类型统计:`, elementTypeCounts)
    console.log(`[Slide ${id}] 所有元素标签:`, topLevelNodes.map(n => n.tagName).join(', '))

    const parseResult = parseSlideElements(elementsNode, { slideId: id, rawXmlByIndex })
    elements = parseResult.elements
    issues = parseResult.issues
    console.log(`[Slide ${id}] 顶层元素 ${topLevelNodes.length} 个，解析后可渲染元素 ${elements.length} 个`)
  } else {
    console.log(`[Slide ${id}] 没有找到 Elements 节点`)
  }

  const activities = parseActivities(slideElement, elements, id, issues)
  return {
    id,
    width,
    height,
    rawXml: xmlString,
    backgroundColor,
    backgroundImage,
    transition: {
      key: transitionKey,
      durationMs: transitionDurationMs
    },
    animationOrders,
    animations,
    issues,
    elements,
    activities
  }
}

import React from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import 'antd/dist/reset.css'
import { readCoursewareFile } from '../../src/courseware/courseware-loader'
import { SlideRenderer } from '../../src/components/SlideRenderer'
import { revokeObjectUrls } from '../../src/viewer/app-utils'

const root = createRoot(document.getElementById('root')!)
let courseware: Awaited<ReturnType<typeof readCoursewareFile>> | undefined
let revision = 0

async function frames() {
  await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
}

export const visualHarness = {
  async load() {
    flushSync(() => root.render(null))
    if (courseware) revokeObjectUrls(courseware.resources)
    courseware = undefined
    const response = await fetch('/__visual_input__')
    if (!response.ok) throw new Error(`无法读取课件：${response.status}`)
    courseware = await readCoursewareFile(new File([await response.blob()], 'input.enbx'))
    return courseware.slideData.map(slide => ({ id: slide.id, width: slide.width, height: slide.height,
      types: [...new Set(slide.elements.map(element => element.type))], animations: slide.animations.length,
      issues: slide.issues }))
  },
  async render(index: number, width: number, height: number) {
    const slide = courseware?.slideData[index]
    if (!slide || !courseware) throw new Error(`页面不存在：${index + 1}`)
    if (Math.abs(slide.width / slide.height - width / height) > 0.01) throw new Error('官方预览与页面宽高比不一致')
    revision++
    // 编辑态展示保存的全部元素，不运行入场动画、互动活动或自动播放。
    // currentIndex 指向本页，让音频等「当前页才显示」的静态控件与官方预览一致。
    flushSync(() => root.render(<div key={revision} id='visual-slide' style={{ width, height, overflow: 'hidden',
      background: '#fff' }}><SlideRenderer slide={slide} scale={width / slide.width}
      resourceMap={courseware.resources} isEditMode slideIndex={0} currentIndex={0} /></div>))
    await frames()
    await document.fonts.ready
    const images = [...document.querySelectorAll('img')]
    await Promise.all(images.map(image => image.decode().catch(() => undefined)))
    // CSS 背景与 SVG image 不一定出现在 HTMLImageElement 列表，浏览器端另有截图稳定性检查。
    const backgrounds = [slide.backgroundImage && courseware.resources[slide.backgroundImage]].filter(Boolean) as string[]
    await Promise.all(backgrounds.map(src => new Promise<void>(resolve => {
      const image = new Image(); image.onload = image.onerror = () => resolve(); image.src = src
    })))
    await frames()
    return { brokenImages: images.filter(image => !image.naturalWidth).length,
      fonts: [...new Set(courseware.slideData[index].elements.flatMap(element =>
        element.type === 'text' ? element.textLines.flatMap(line => line.textRuns.map(run => run.fontFamily)) : []))] }
  }
}

Object.assign(window, { visualHarness })

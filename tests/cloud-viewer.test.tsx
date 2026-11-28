import assert from 'node:assert/strict'
import { test } from 'node:test'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { Window } from 'happy-dom'

test('云 Viewer 仅在加载较慢时显示提示，缓存翻页不闪烁，关闭后拒绝迟到页', async () => {
  const dom = new Window({ url: 'https://enbx.local/' })
  const messages: any[] = []
  const listeners = new Set<(event: any) => void>()
  Object.assign(dom, { chrome: { webview: {
    postMessage: (message: any) => messages.push(message),
    addEventListener: (_: string, listener: (event: any) => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: (event: any) => void) => listeners.delete(listener)
  } } })
  Object.assign(globalThis, { window: dom, document: dom.document,
    DOMParser: dom.DOMParser, XMLSerializer: dom.XMLSerializer, Node: dom.Node, HTMLElement: dom.HTMLElement,
    ShadowRoot: dom.ShadowRoot, SVGElement: dom.SVGElement,
    ResizeObserver: dom.ResizeObserver, getComputedStyle: dom.getComputedStyle.bind(dom),
    requestAnimationFrame: dom.requestAnimationFrame.bind(dom), cancelAnimationFrame: dom.cancelAnimationFrame.bind(dom),
    localStorage: dom.localStorage, IS_REACT_ACT_ENVIRONMENT: true, React })
  const { CloudViewer } = await import('../src/components/CloudViewer')
  const originalFetch = globalThis.fetch
  let release!: (response: Response) => void
  const delayed = new Promise<Response>(resolve => { release = resolve })
  let releaseThird!: (response: Response) => void
  const third = new Promise<Response>(resolve => { releaseThird = resolve })
  let releaseFourth!: (response: Response) => void
  const fourth = new Promise<Response>(resolve => { releaseFourth = resolve })
  const files = ['Board.xml', 'Slides/Slide_0.xml', 'Slides/Slide_1.xml', 'Slides/Slide_2.xml', 'Slides/Slide_3.xml']
  const slide = (id: string) => `<Slide><Id>${id}</Id><Elements/></Slide>`
  globalThis.fetch = async input => {
    const url = String(input)
    if (url.endsWith('manifest.json')) return Response.json({ protocolVersion: 1, sessionId: 's', name: '测试',
      files: files.map(path => ({ path })) })
    if (url.endsWith('Board.xml')) return new Response('<Board><Slides><Item>a</Item><Item>b</Item><Item>c</Item><Item>d</Item></Slides></Board>')
    if (url.endsWith('Slide_0.xml')) return new Response(slide('a'))
    if (url.includes('Slide_1.xml')) return delayed
    return url.includes('Slide_2.xml') ? third : fourth
  }
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const render = (command: any = null) => <CloudViewer manifestUrl='https://enbx.local/courseware/s/manifest.json'
    onClear={() => {}} clickToNextEnabled={true} pagerPosition='both' showAnimationProgress={false}
    hideToolbar={true} navigationCommand={command} />
  try {
    await act(async () => { root.render(render()); await new Promise(resolve => setTimeout(resolve, 30)) })
    assert.equal(messages.filter(m => m.type === 'enbx:document-loaded').length, 1)
    assert.deepEqual(messages.find(m => m.type === 'enbx:document-loaded').slideIds, ['a', 'b', 'c', 'd'])
    const command = { id: 1, direction: 'next', requestId: 'n' }
    await act(async () => root.render(render(command)))
    assert.equal(messages.filter(m => m.type === 'enbx:navigation-complete').length, 0)
    assert.doesNotMatch(container.textContent!, /正在加载页面/)
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 300)) })
    assert.match(container.textContent!, /正在加载页面/)
    await act(async () => { release(new Response(slide('b'))); await new Promise(resolve => setTimeout(resolve, 10)) })
    const completion = messages.find(m => m.type === 'enbx:navigation-complete')
    assert.equal(completion.page, 2)
    const changed = messages.find(m => m.type === 'enbx:page-changed')
    assert.equal(changed.page, 2)
    assert.equal(changed.sessionId, 's')
    assert.doesNotMatch(container.textContent!, /正在加载页面/)

    // 监听整个翻页过程，防止只检查最终状态而漏掉短暂闪烁。
    let flashed = false
    const observer = new dom.MutationObserver(() => {
      if (container.textContent!.includes('正在加载页面')) flashed = true
    })
    observer.observe(container, { childList: true, subtree: true, characterData: true })
    await act(async () => root.render(render({ id: 2, direction: 'prev', requestId: 'cached-prev' })))
    await act(async () => root.render(render({ id: 3, direction: 'next', requestId: 'cached-next' })))
    assert.equal(messages.find(m => m.requestId === 'cached-prev')?.page, 1)
    assert.equal(messages.find(m => m.requestId === 'cached-next')?.page, 2)
    await act(async () => root.render(render({ id: 4, direction: 'next', requestId: 'fast' })))
    await act(async () => { releaseThird(new Response(slide('c'))); await new Promise(resolve => setTimeout(resolve, 10)) })
    assert.equal(messages.find(m => m.requestId === 'fast')?.page, 3)
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 300)) })
    assert.equal(flashed, false)
    observer.disconnect()

    await act(async () => root.render(render({ id: 5, direction: 'next', requestId: 'late' })))
    await act(async () => {
      for (const listener of listeners) listener({ data: { type: 'enbx:close-cloud', sessionId: 's' } })
    })
    assert.equal(container.textContent, '')
    await act(async () => {
      releaseFourth(new Response(slide('d')))
      await new Promise(resolve => setTimeout(resolve, 300))
    })
    assert.equal(container.textContent, '')
    assert.equal(messages.filter(m => m.type === 'enbx:page-changed').length, 4)
    assert.equal(messages.find(m => m.requestId === 'late')?.page, 0)
  } finally {
    await act(async () => root.unmount())
    globalThis.fetch = originalFetch
    dom.happyDOM.abort()
  }
})

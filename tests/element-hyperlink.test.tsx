import assert from 'node:assert/strict'
import { test } from 'node:test'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { Window } from 'happy-dom'
import { SlideRenderer } from '../src/components/SlideRenderer'
import { parseSlideXML } from '../src/enbx/parser'
import { normalizeSlideId, parseElementHyperlink } from '../src/viewer/element-hyperlink'

const window = new Window()
Object.assign(globalThis, { window, document: window.document, DOMParser: window.DOMParser,
  XMLSerializer: window.XMLSerializer, HTMLElement: window.HTMLElement, Element: window.Element,
  SVGElement: window.SVGElement, ShadowRoot: window.ShadowRoot, CSS: window.CSS,
  getComputedStyle: window.getComputedStyle.bind(window), IS_REACT_ACT_ENVIRONMENT: true, React })

test('解析真实课件中的 SlideJump、Http 与直接网页链接，拒绝脚本协议', () => {
  assert.deepEqual(parseElementHyperlink('swaction://SlideJump?SlideId=9191d08f6ffb424a90de65c31298924a'),
    { type: 'slide', slideId: '9191d08f6ffb424a90de65c31298924a' })
  // 写作课件里 slideId 小写，且存在带短横线/花括号的 GUID。
  assert.deepEqual(parseElementHyperlink('swaction://SlideJump?slideId={02969868-54af-4214-912d-b91541cc70ac}'),
    { type: 'slide', slideId: '{02969868-54af-4214-912d-b91541cc70ac}' })
  assert.deepEqual(parseElementHyperlink('swaction://Http?url=https%3A%2F%2Fexample.com%2Fa%3Fb%3D1'),
    { type: 'url', url: 'https://example.com/a?b=1' })
  assert.deepEqual(parseElementHyperlink('https://example.com/path'), { type: 'url', url: 'https://example.com/path' })
  assert.equal(parseElementHyperlink('javascript:alert(1)'), null)
  assert.equal(parseElementHyperlink('swaction://Http?url=javascript%3Aalert(1)'), null)
  assert.equal(parseElementHyperlink(''), null)
  assert.equal(normalizeSlideId('{02969868-54AF-4214-912D-B91541CC70AC}'),
    normalizeSlideId('0296986854af4214912db91541cc70ac'))
})

test('播放态为元素挂透明 Hyperlink 热区，编辑态不挂载', async () => {
  const slide = parseSlideXML(`<Slide><Id>s</Id><Width>800</Width><Height>600</Height><Elements>
    <Text><Id>link</Id><X>10</X><Y>20</Y><Width>100</Width><Height>40</Height>
      <Hyperlink>swaction://SlideJump?SlideId=target</Hyperlink>
      <RichText><RichText><Text>跳转</Text></RichText></RichText></Text>
  </Elements></Slide>`)
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container as unknown as HTMLElement)
  let opened: string[] = []
  const render = (isEditMode: boolean) => act(async () => root.render(<SlideRenderer
    slide={slide} isEditMode={isEditMode} onElementHyperlink={uri => opened.push(uri)} />))
  await render(false)
  const hotspot = container.querySelector('[data-element-hyperlink="link"]') as HTMLButtonElement
  assert.equal(hotspot?.getAttribute('aria-label'), '跳转页面')
  await act(async () => hotspot.click())
  assert.deepEqual(opened, ['swaction://SlideJump?SlideId=target'])
  await render(true)
  assert.equal(container.querySelector('[data-element-hyperlink="link"]'), null)
  await act(async () => root.unmount())
  container.remove()
})

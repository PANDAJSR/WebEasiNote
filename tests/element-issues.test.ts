import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Window } from 'happy-dom'
import { collectUnknownParameters } from '../src/enbx/element-issues'
import type { SlideIssue } from '../src/types'

const window = new Window()
Object.assign(globalThis, { window, document: window.document, DOMParser: window.DOMParser,
  XMLSerializer: window.XMLSerializer, HTMLElement: window.HTMLElement, Element: window.Element })

function element(xml: string) {
  return new window.DOMParser().parseFromString(xml, 'text/xml').documentElement
}

test('默认 HasMask/RotateOrigin 与元数据不产生兼容性问题，非默认遮罩仍报告', () => {
  const issues: SlideIssue[] = []
  collectUnknownParameters(element(`<Shape>
    <HasMask>False</HasMask><RotateOrigin>0.5,0.5</RotateOrigin>
    <SaveInfoMetadata><SupportsFallback>True</SupportsFallback></SaveInfoMetadata>
    <ShowRotateOrigin>False</ShowRotateOrigin>
    <PenSetting/><TextWidth>51.84</TextWidth><TextMargin>1,2,3,4</TextMargin>
    <TextContainerMargin>0,0,0,0</TextContainerMargin><IsTextLocationCustomize>True</IsTextLocationCustomize>
    <Line><HeadEnd><Type>None</Type></HeadEnd></Line><FlipHorizontal>False</FlipHorizontal>
  </Shape>`), 'Shape', 's', 'shape', issues)
  assert.deepEqual(issues, [])

  const enabled: SlideIssue[] = []
  collectUnknownParameters(element(`<Shape>
    <HasMask>True</HasMask><RotateOrigin>0.2,0.3</RotateOrigin><UnknownField>1</UnknownField>
  </Shape>`), 'Shape', 's', 'shape', enabled)
  assert.deepEqual(enabled.map(issue => issue.name).sort(), ['HasMask', 'RotateOrigin', 'UnknownField'])

  const text: SlideIssue[] = []
  collectUnknownParameters(element(`<Text>
    <HasMask>False</HasMask><RotateOrigin>0.5,0.5</RotateOrigin><SaveInfoMetadata/>
    <Hyperlink>swaction://SlideJump?SlideId=x</Hyperlink><BorderBrush/><Fill/>
  </Text>`), 'Text', 's', 'text', text)
  assert.deepEqual(text, [])
})

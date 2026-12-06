import assert from 'node:assert/strict'
import { test } from 'node:test'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { Window } from 'happy-dom'
import { SlideRenderer } from '../src/components/SlideRenderer'
import { parseSlideXML } from '../src/enbx/parser'
import { advanceChoice, choiceSession, CHOICE_COUNTDOWN_MS, CHOICE_FEEDBACK_MS } from '../src/viewer/activities/choice'

const window = new Window()
Object.assign(globalThis, { window, document: window.document, DOMParser: window.DOMParser,
  XMLSerializer: window.XMLSerializer, HTMLElement: window.HTMLElement, Element: window.Element,
  SVGElement: window.SVGElement, ShadowRoot: window.ShadowRoot, CSS: window.CSS,
  getComputedStyle: window.getComputedStyle.bind(window), IS_REACT_ACT_ENVIRONMENT: true, React })
window.matchMedia = (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })) as typeof window.matchMedia

const slideXml = (interval = '5000') => `<Slide><Id>c</Id><Width>1600</Width><Height>900</Height><Elements>
  <ActivityItem><Id>old</Id><ActivityId>a</ActivityId><ResourceType>Material</ResourceType><Width>100</Width><Height>50</Height>
  <RichText><RichText><Text>原始活动角色</Text></RichText></RichText></ActivityItem></Elements>
  <Activity><Id>a</Id><Key>Choice</Key><Config><ChoiceActivityConfig><Theme>知识竞赛</Theme><Interval>${interval}</Interval>
  <ChoiceQuestions>
    <ChoiceQuestion><Title><RichText><Text>第一题</Text></RichText></Title><OptionItems>
      <OptionItem><Option><RichText><Text>甲</Text></RichText></Option><Answer>true</Answer></OptionItem>
      <OptionItem><Option><RichText><Text>乙</Text></RichText></Option><Answer>false</Answer></OptionItem>
      <OptionItem><Option><RichText><Text>丙</Text></RichText></Option><Answer>false</Answer></OptionItem>
      <OptionItem><Option><RichText><Text>丁</Text></RichText></Option><Answer>false</Answer></OptionItem>
    </OptionItems></ChoiceQuestion>
    <ChoiceQuestion><Title><RichText><Text>第二题</Text></RichText></Title><OptionItems>
      <OptionItem><Option><RichText><Text>甲</Text></RichText></Option><Answer>true</Answer></OptionItem>
      <OptionItem><Option><RichText><Text>乙</Text></RichText></Option><Answer>true</Answer></OptionItem>
      <OptionItem><Option><RichText><Text>丙</Text></RichText></Option><Answer>false</Answer></OptionItem>
      <OptionItem><Option><RichText><Text>丁</Text></RichText></Option><Answer>false</Answer></OptionItem>
    </OptionItems></ChoiceQuestion>
  </ChoiceQuestions></ChoiceActivityConfig></Config></Activity></Slide>`

test('答题比赛开始页、Ready-Go、双人作答、反馈、结束与查看答案', async () => {
  const slide = parseSlideXML(slideXml())
  const definition = slide.activities![0]
  const saved = JSON.stringify(definition)
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const render = async () => act(async () => root.render(<SlideRenderer slide={slide} scale={0.75} />))
  const click = async (label: string, scope: ParentNode = host) => {
    const button = Array.from(scope.querySelectorAll('button')).find(node => node.getAttribute('aria-label') === label)
    assert.ok(button, `missing ${label}`)
    await act(async () => button.click())
  }

  await render()
  assert.ok(host.querySelector('[data-activity-canvas="Choice"]'))
  assert.ok(host.textContent?.includes('知识竞赛'))
  assert.ok(host.textContent?.includes('共 2 题'))

  await click('开始答题')
  assert.equal(choiceSession(definition).state, 'countdown')

  await act(async () => { advanceChoice(definition, CHOICE_COUNTDOWN_MS); await render() })
  assert.equal(choiceSession(definition).state, 'running')
  assert.ok(host.textContent?.includes('第一题'))
  assert.ok(host.textContent?.includes('甲'))

  // 单选点击即提交：左玩家答对，立即结算并 +100。
  await click('玩家1选择A')
  assert.equal(choiceSession(definition).result, 'correct')
  assert.equal(choiceSession(definition).players[0].score, 100)
  assert.ok(host.textContent?.includes('回答正确'))

  await act(async () => { advanceChoice(definition, CHOICE_FEEDBACK_MS); await render() })
  assert.equal(choiceSession(definition).index, 1)
  assert.ok(host.textContent?.includes('第二题'))
  assert.ok(host.textContent?.includes('多选题'))

  // 多选点选不提交，选择 A、B 后按提交。
  await click('玩家1选择A')
  await click('玩家1选择B')
  assert.equal(choiceSession(definition).players[0].committed, false)
  assert.deepEqual(choiceSession(definition).players[0].selected, [0, 1])
  await click('玩家1提交答案')
  assert.equal(choiceSession(definition).players[0].score, 200)

  await act(async () => { advanceChoice(definition, CHOICE_FEEDBACK_MS); await render() })
  assert.equal(choiceSession(definition).state, 'finished')
  assert.ok(host.querySelector('button[aria-label="查看答案"]'))

  await click('查看答案')
  assert.equal(choiceSession(definition).reviewing, true)
  assert.ok(host.querySelector('button[aria-label="返回排名"]'))

  await click('重新开始')
  assert.equal(choiceSession(definition).state, 'start')
  assert.equal(choiceSession(definition).players[0].score, 0)
  assert.equal(JSON.stringify(definition), saved)

  await act(async () => root.unmount())
  host.remove()
})

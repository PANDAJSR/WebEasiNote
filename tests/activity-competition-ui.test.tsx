import assert from 'node:assert/strict'
import { test } from 'node:test'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { Window } from 'happy-dom'
import { SlideRenderer } from '../src/components/SlideRenderer'
import { parseSlideXML } from '../src/enbx/parser'
import { advanceCompetition, competitionSession } from '../src/viewer/activities/competition'

const window = new Window()
Object.assign(globalThis, { window, document: window.document, DOMParser: window.DOMParser,
  XMLSerializer: window.XMLSerializer, HTMLElement: window.HTMLElement, Element: window.Element,
  SVGElement: window.SVGElement, ShadowRoot: window.ShadowRoot, CSS: window.CSS,
  getComputedStyle: window.getComputedStyle.bind(window), IS_REACT_ACT_ENVIRONMENT: true, React })
window.matchMedia = (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })) as typeof window.matchMedia

test('分组竞争答对爆点、连击条与答错红条按官方控件出现', async () => {
  const items = [0, 1, 2, 3]
  const xml = `<Slide><Id>c</Id><Width>1280</Width><Height>720</Height><Elements>
    ${items.map(index => `<ActivityItem><Id>m${index}</Id><ActivityId>a</ActivityId><ResourceType>Material</ResourceType><Width>160</Width><Height>120</Height><RichText><RichText><Text>素材${index}</Text></RichText></RichText></ActivityItem>`).join('')}
    </Elements><Activity><Id>a</Id><Key>GroupCompetition</Key><Config><GroupCompetitionConfig><Difficulty>High</Difficulty><Items>
    ${items.map(index => `<GroupCompetitionItem><Id>m${index}</Id><Text>素材${index}</Text><IsCorrect>True</IsCorrect></GroupCompetitionItem>`).join('')}
    </Items></GroupCompetitionConfig></Config></Activity></Slide>`
  const slide = parseSlideXML(xml)
  const definition = slide.activities![0]
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host as unknown as HTMLElement)
  const render = () => act(async () => root.render(<SlideRenderer slide={slide} />))
  const clickText = async (label: string) => {
    const button = Array.from(host.querySelectorAll('button')).find(node => node.getAttribute('aria-label') === label)
    assert.ok(button, label)
    await act(async () => button.click())
  }
  await render()
  await clickText('开始')
  const session = competitionSession(definition)
  await act(async () => { advanceCompetition(session, 3000); await render() })
  for (const drop of session.players[0].drops) drop.double = false
  for (let index = 0; index < 3; index++) {
    const item = host.querySelector('[data-competition-item][data-competition-player="0"]') as unknown as HTMLElement
    assert.ok(item, `第 ${index + 1} 个素材`)
    await act(async () => { item.click(); await render() })
    assert.ok(host.querySelector('img[src*="iscorrect"]'))
    await act(async () => { advanceCompetition(session, 1750); await render() })
  }
  assert.equal(session.players[0].combo, 3)
  assert.equal(session.players[0].score, 32)
  assert.ok(host.querySelector('[data-competition-combo="3"]'))
  session.players[0].drops[3].correct = false
  const wrong = host.querySelector('[data-competition-item][data-competition-player="0"]') as unknown as HTMLElement
  assert.ok(wrong)
  await act(async () => { wrong.click(); await render() })
  assert.ok(host.querySelector('[data-competition-wrongred]'))
  assert.equal(session.players[0].score, 27)
  // 官方暂停会冻结命中/红条/连击故事板；网页对应冻结 CSS 动画。
  await clickText('暂停')
  assert.equal((host.querySelector('[data-competition-wrongred]') as HTMLElement).style.animationPlayState, 'paused')
  await act(async () => root.unmount())
  host.remove()
})

test('分组竞争页面启动、计分去重、选择/失焦/离页暂停、恢复会话与重置', async () => {
  const slide = parseSlideXML('<Slide><Id>s</Id><Width>800</Width><Height>600</Height><Elements><ActivityItem><Id>m</Id><ActivityId>a</ActivityId><ResourceType>Material</ResourceType><Width>100</Width><Height>60</Height><RichText><RichText><Text>正确素材</Text></RichText></RichText></ActivityItem></Elements><Activity><Id>a</Id><Key>GroupCompetition</Key><Config><GroupCompetitionConfig><Difficulty>Low</Difficulty><Items><GroupCompetitionItem><Id>m</Id><Text>正确素材</Text><IsCorrect>True</IsCorrect></GroupCompetitionItem></Items></GroupCompetitionConfig></Config></Activity></Slide>')
  const saved = JSON.stringify(slide)
  const definition = slide.activities![0]
  const host = document.createElement('div')
  document.body.appendChild(host)
  let root = createRoot(host as unknown as HTMLElement)
  const render = (paused = false) => act(async () => root.render(<SlideRenderer slide={slide}
    playbackSelection={{ enabled: paused, onChange() {}, onDuplicate() {}, onCommand() {} }} />))
  const clickText = async (label: string) => {
    const button = Array.from(host.querySelectorAll('button')).find(node => node.getAttribute('aria-label') === label || node.textContent?.replace(/\s/g, '') === label)
    assert.ok(button, label)
    await act(async () => button.click())
  }
  await render()
  assert.ok(host.querySelector('[data-activity-canvas="GroupCompetition"]'))
  assert.ok(host.querySelector('[aria-label="难度"] [aria-label="简单"]'))
  assert.equal(host.querySelector('.ant-radio-group'), null)
  await clickText('开始')
  assert.ok(host.querySelector('[data-competition-countdown]'))
  assert.equal(host.querySelector('[data-competition-item]'), null)
  await act(async () => { advanceCompetition(competitionSession(definition), 3000); await render() })
  const item = host.querySelector('[data-competition-item][data-competition-player="0"]') as unknown as HTMLElement
  assert.ok(item)
  await act(async () => { item.click(); item.click() })
  assert.equal(competitionSession(definition).players[0].score, 10)
  assert.equal(competitionSession(definition).players[1].score, 0)
  await render(true)
  assert.equal(competitionSession(definition).state, 'paused')
  await render()
  await clickText('继续')
  await act(async () => window.dispatchEvent(new window.Event('blur')))
  assert.equal(competitionSession(definition).state, 'paused')
  await clickText('继续')
  await act(async () => root.unmount())
  assert.equal(competitionSession(definition).state, 'paused')
  root = createRoot(host as unknown as HTMLElement)
  await render()
  assert.ok(host.querySelector('[aria-label="第 1 组：10 分"]'))
  await clickText('重新开始')
  assert.equal(competitionSession(definition).state, 'ready')
  await clickText('四组')
  await clickText('困难')
  await clickText('开始')
  assert.equal(competitionSession(definition).players[0].score, 0)
  assert.equal(host.querySelectorAll('[data-competition-header]').length, 2)
  assert.equal(host.querySelectorAll('[data-competition-pair]').length, 2)
  await act(async () => { advanceCompetition(competitionSession(definition), 100000); await render() })
  assert.equal(competitionSession(definition).state, 'finished')
  assert.ok(host.textContent?.includes('平局'))
  assert.ok(host.textContent?.includes('最高连击'))
  assert.equal(JSON.stringify(slide), saved)
  await act(async () => root.unmount())
  host.remove()
  await window.happyDOM.close()
})

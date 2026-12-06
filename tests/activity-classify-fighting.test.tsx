import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { Window } from 'happy-dom'
import { SlideRenderer } from '../src/components/SlideRenderer'
import { parseSlideXML } from '../src/enbx/parser'
import type { ActivityDefinition } from '../src/types'
import {
  beginClassifyPlaying, classifyClock, classifyGame, finishClassifyGame, pauseClassifyGame,
  resetClassifyGame, resumeClassifyGame, scoreClassifyDrop, startClassifyReadyGo
} from '../src/viewer/activities/classify-game'

const window = new Window()
Object.assign(globalThis, { window, document: window.document, DOMParser: window.DOMParser,
  XMLSerializer: window.XMLSerializer, HTMLElement: window.HTMLElement, Element: window.Element,
  SVGElement: window.SVGElement, ShadowRoot: window.ShadowRoot, CSS: window.CSS,
  getComputedStyle: window.getComputedStyle.bind(window), IS_REACT_ACT_ENVIRONMENT: true, React })
const captures = new Set<number>()
window.HTMLElement.prototype.setPointerCapture = function (id: number) { captures.add(id) }
window.HTMLElement.prototype.hasPointerCapture = function (id: number) { return captures.has(id) }
window.HTMLElement.prototype.releasePointerCapture = function (id: number) { captures.delete(id) }
const xml = readFileSync(new URL('./fixtures/activity-classify.xml', import.meta.url), 'utf8')
  .replace('Classical', 'Fighting')

function fakeDefinition() {
  return { id: 'theme', key: 'Classify', mode: 'Fighting', categories: [], playable: true,
    diagnostics: [], isPlayAudio: false, rawXml: '' } as unknown as ActivityDefinition
}

test('Fighting 计分：连击三后 +12，答错扣 5 或清零，结算按分数/用时排序并保留历史', () => {
  const definition = fakeDefinition()
  const session = startClassifyReadyGo(definition)
  assert.equal(session.stage, 'readygo')
  beginClassifyPlaying(definition)
  assert.equal(session.stage, 'playing')
  scoreClassifyDrop(definition, true)
  assert.equal(session.score, 10)
  assert.equal(session.combo, 1)
  scoreClassifyDrop(definition, true)
  assert.equal(session.score, 20)
  assert.equal(session.combo, 2)
  scoreClassifyDrop(definition, true)
  // 官方 `CurrentCombo >= 2` 时 +12。
  assert.equal(session.score, 32)
  assert.equal(session.combo, 3)
  assert.equal(session.maxCombo, 3)
  assert.equal(session.comboEvent?.combo, 3)
  scoreClassifyDrop(definition, false)
  assert.equal(session.score, 27)
  assert.equal(session.combo, 0)
  // 分数 <5 时扣到 0，而不是负分。
  session.score = 3
  scoreClassifyDrop(definition, false)
  assert.equal(session.score, 0)

  session.score = 32
  session.elapsedMs = 65_000
  pauseClassifyGame(definition)
  assert.equal(session.stage, 'paused')
  resumeClassifyGame(definition)
  assert.equal(session.stage, 'playing')
  session.elapsedMs = 65_000
  finishClassifyGame(definition)
  assert.equal(session.stage, 'finished')
  assert.equal(session.ranks.length, 1)
  assert.equal(session.ranks[0].playerName, '玩家 1')
  assert.equal(session.ranks[0].score, 32)
  assert.equal(session.ranks[0].rank, 1)
  assert.equal(classifyClock(session.ranks[0].timeMs), '01 : 05')
  // 官方 Finish 之后 PlayerNumber++；重置保留玩家序号与历史成绩。
  assert.equal(session.playerNumber, 2)
  resetClassifyGame(definition)
  assert.equal(session.stage, 'ready')
  assert.equal(session.score, 0)
  assert.equal(session.playerNumber, 2)
  assert.equal(session.ranks.length, 1)
})

test('Fighting 排行同分用时短优先，完全同分同秒并列', () => {
  const definition = fakeDefinition()
  const session = classifyGame(definition)
  session.ranks.push(
    { playerName: '玩家 1', score: 20, timeMs: 30_000, rank: 0, createdAt: 1 },
    { playerName: '玩家 2', score: 32, timeMs: 40_000, rank: 0, createdAt: 2 },
    { playerName: '玩家 3', score: 20, timeMs: 20_000, rank: 0, createdAt: 3 },
    { playerName: '玩家 4', score: 20, timeMs: 20_000, rank: 0, createdAt: 4 }
  )
  session.stage = 'playing'
  session.playerNumber = 5
  session.score = 15
  session.elapsedMs = 10_000
  finishClassifyGame(definition)
  const names = session.ranks.map(entry => entry.playerName)
  assert.deepEqual(names, ['玩家 2', '玩家 3', '玩家 4', '玩家 1', '玩家 5'])
  assert.deepEqual(session.ranks.map(entry => entry.rank), [1, 2, 2, 4, 5])
})

test('Fighting 开始页、Ready-Go、HUD 计分/暂停与结算排行', async t => {
  const slide = parseSlideXML(xml)
  const definition = slide.activities![0]
  assert.equal(definition.mode, 'Fighting')
  assert.equal(definition.playable, true)
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container as unknown as HTMLElement)
  t.after(async () => {
    await act(async () => root.unmount())
    container.remove()
  })
  await act(async () => root.render(<SlideRenderer slide={slide} resourceMap={{}} />))
  const node = (id: string) => container.querySelector(`[data-element-id="${id}"]`) as unknown as HTMLElement
  const pointer = (type: string, x: number, y: number, material = 'apple') => act(async () => node(material)
    .dispatchEvent(new window.PointerEvent(type, { bubbles: true, pointerId: 1, button: 0,
      clientX: x, clientY: y }) as unknown as Event))

  // 开始页出现时官方 Reset 隐藏全部 ActivityElement。
  assert.ok(container.querySelector('[data-classify-start]'))
  assert.equal(node('apple').style.visibility, 'hidden')
  assert.equal(node('fruit').style.visibility, 'hidden')
  await act(async () => (container.querySelector('[data-classify-start] button') as unknown as HTMLButtonElement).click())
  assert.ok(container.querySelector('[data-classify-countdown]'))
  assert.equal(node('apple').style.visibility, 'hidden')

  // Ready-Go 2.1s 后显示素材和 HUD。
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 2250)) })
  assert.equal(container.querySelector('[data-classify-countdown]'), null)
  assert.ok(container.querySelector('[data-classify-hud]'))
  assert.equal(container.querySelector('[data-classify-score]')?.textContent, '0')
  assert.equal(node('apple').style.visibility, '')

  // 答对 +10。
  await pointer('pointerdown', 60, 320)
  await pointer('pointerup', 40, 30)
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 500)) })
  assert.equal(container.querySelector('[data-classify-score]')?.textContent, '10')
  assert.equal(node('apple').style.visibility, 'hidden')

  // 暂停时 HUD 计时冻结并显示官方暂停面板，继续后回到 playing。
  await act(async () => (container.querySelector('[data-classify-hud] button[aria-label="暂停"]') as unknown as HTMLButtonElement).click())
  assert.ok(container.querySelector('[data-classify-pause]'))
  await act(async () => (Array.from(container.querySelectorAll('[data-classify-pause] button'))
    .find(button => button.getAttribute('aria-label') === '继续') as unknown as HTMLButtonElement).click())
  assert.equal(container.querySelector('[data-classify-pause]'), null)
  assert.ok(container.querySelector('[data-classify-hud]'))

  // 答错扣 5，再把小猫放进动物容器；全部完成后进入排行。
  await pointer('pointerdown', 320, 320, 'cat')
  await pointer('pointerup', 40, 30, 'cat')
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 950)) })
  assert.equal(container.querySelector('[data-classify-score]')?.textContent, '5')
  await pointer('pointerdown', 320, 320, 'cat')
  await pointer('pointerup', 400, 30, 'cat')
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 600)) })
  const finished = container.querySelector('[data-activity-completed="ClassifyFighting"]')
  assert.ok(finished)
  const card = container.querySelector('[data-classify-rank="1"]')
  assert.equal(card?.getAttribute('data-player'), '玩家 1')
  assert.ok(card?.textContent?.includes('15'))
  assert.ok(card?.textContent?.includes('用时'))
  assert.equal(node('apple').style.visibility, 'hidden')
  assert.equal(node('cat').style.visibility, 'hidden')

  // 查看答案页使用官方 696×780 容器背景，返回后回到排行。
  await act(async () => (container.querySelector('[aria-label="查看答案"]') as unknown as HTMLButtonElement).click())
  assert.ok(container.querySelector('[data-activity-completed="ClassifyFightingAnswers"]'))
  assert.equal(container.querySelectorAll('[data-activity-completed="ClassifyFightingAnswers"] img[src*="classifyactivityfinishedbackground"]').length, 2)
  await act(async () => (container.querySelector('[aria-label="返回"]') as unknown as HTMLButtonElement).click())
  assert.ok(container.querySelector('[data-activity-completed="ClassifyFighting"]'))

  // 再玩一次回到开始页：玩家序号 +1，并显示当前最高分。
  await act(async () => (container.querySelector('[aria-label="再玩一次"]') as unknown as HTMLButtonElement).click())
  const start = container.querySelector('[data-classify-start]')
  assert.ok(start?.textContent?.includes('玩家 2'))
  assert.ok(start?.textContent?.includes('当前最高分：15'))
  assert.equal(node('apple').style.visibility, 'hidden')
})

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Window } from 'happy-dom'
import { parseSlideXML } from '../src/enbx/parser'
import {
  advanceChoice, choiceIsMulti, choiceSession, commitChoice, pauseChoice,
  prepareChoice, restartChoice, resumeChoice, selectChoiceOption, toggleChoiceReview,
  CHOICE_COUNTDOWN_MS, CHOICE_FEEDBACK_MS
} from '../src/viewer/activities/choice'

const window = new Window()
Object.assign(globalThis, { DOMParser: window.DOMParser, XMLSerializer: window.XMLSerializer })

/** 两题：第一题单选，第二题多选；计时 5 秒便于断言倒数音。 */
const choiceXml = (interval = '5000') => `<Slide><Id>choice</Id><Width>1920</Width><Height>1080</Height>
  <Elements /><Activity><Id>a</Id><Key>Choice</Key><Config><ChoiceActivityConfig>
  <Theme>知识竞赛</Theme><Interval>${interval}</Interval><ChoiceQuestions>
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

test('选择题读取主题、毫秒计时、题目与单选/多选判定', () => {
  const definition = parseSlideXML(choiceXml()).activities![0]
  assert.deepEqual(definition.diagnostics, [])
  assert.equal(definition.choice?.title, '知识竞赛')
  assert.equal(definition.choice?.interval, 5000)
  assert.equal(definition.questions?.length, 2)
  assert.deepEqual(definition.questions![0].options.map(option => option.correct), [true, false, false, false])
  assert.deepEqual(definition.questions![1].options.map(option => option.correct), [true, true, false, false])
  assert.equal(choiceIsMulti(definition, 0), false)
  assert.equal(choiceIsMulti(definition, 1), true)
  for (const interval of ['0', '-1', 'abc', '']) {
    assert.equal(parseSlideXML(choiceXml(interval)).activities![0].playable, false)
  }
})

test('Ready-Go 后开始答题，单选点击即提交并立即结束本题', () => {
  const definition = parseSlideXML(choiceXml()).activities![0]
  prepareChoice(definition)
  const session = choiceSession(definition)
  assert.equal(session.state, 'countdown')
  // Ready-Go 结束前不能作答。
  assert.equal(selectChoiceOption(definition, 0, 0), null)
  advanceChoice(definition, CHOICE_COUNTDOWN_MS - 1)
  assert.equal(session.state, 'countdown')
  advanceChoice(definition, 1)
  assert.equal(session.state, 'running')
  assert.equal(session.index, 0)
  assert.equal(session.remaining, 5000)
  // 左玩家选对：立即 +100，右玩家记为未答。
  assert.equal(selectChoiceOption(definition, 0, 0), 'correct')
  assert.equal(session.result, 'correct')
  assert.equal(session.resultPlayer, 0)
  assert.equal(session.players[0].score, 100)
  assert.equal(session.players[0].right, 1)
  assert.equal(session.players[1].committed, true)
  assert.equal(session.players[1].correct, null)
  assert.equal(session.feedbackRemaining, CHOICE_FEEDBACK_MS)
})

test('双方都答错才结束本题，先答错者不阻塞另一方', () => {
  const definition = parseSlideXML(choiceXml()).activities![0]
  prepareChoice(definition)
  advanceChoice(definition, CHOICE_COUNTDOWN_MS)
  assert.equal(selectChoiceOption(definition, 0, 2), null)
  assert.equal(choiceSession(definition).result, null)
  assert.equal(choiceSession(definition).players[0].wrong, 1)
  // 同一玩家不能重复提交。
  assert.equal(selectChoiceOption(definition, 0, 0), null)
  assert.equal(choiceSession(definition).players[0].committed, true)
  assert.equal(commitChoice(definition, 1), 'wrong')
  assert.equal(choiceSession(definition).result, 'wrong')
  assert.equal(choiceSession(definition).players[1].wrong, 1)
})

test('多选需要手动提交，选错集合记为错误', () => {
  const definition = parseSlideXML(choiceXml()).activities![0]
  prepareChoice(definition)
  advanceChoice(definition, CHOICE_COUNTDOWN_MS)
  // 第一题结算并推进到第二题。
  selectChoiceOption(definition, 0, 0)
  advanceChoice(definition, CHOICE_FEEDBACK_MS)
  assert.equal(choiceSession(definition).index, 1)
  assert.equal(choiceIsMulti(definition), true)
  // 多选点击只切换选中状态，不提交。
  assert.equal(selectChoiceOption(definition, 0, 0), null)
  assert.equal(selectChoiceOption(definition, 0, 1), null)
  assert.deepEqual(choiceSession(definition).players[0].selected, [0, 1])
  assert.equal(choiceSession(definition).players[0].committed, false)
  assert.equal(commitChoice(definition, 0), 'correct')
  assert.equal(choiceSession(definition).players[0].score, 200)
  assert.equal(choiceSession(definition).players[0].right, 2)
})

test('计时到零双方记未答，超时音只触发一次', () => {
  const definition = parseSlideXML(choiceXml()).activities![0]
  prepareChoice(definition)
  advanceChoice(definition, CHOICE_COUNTDOWN_MS)
  const session = choiceSession(definition)
  // 最后 3 秒逐秒返回倒计时音，到零触发超时音。
  assert.deepEqual(advanceChoice(definition, 2000), { countdown: true, timeout: false, finished: false })
  assert.deepEqual(advanceChoice(definition, 1000), { countdown: true, timeout: false, finished: false })
  assert.deepEqual(advanceChoice(definition, 1000), { countdown: true, timeout: false, finished: false })
  assert.deepEqual(advanceChoice(definition, 1000), { countdown: false, timeout: true, finished: false })
  assert.equal(session.result, 'timeout')
  assert.deepEqual(session.players.map(player => player.timeouts), [1, 1])
  assert.deepEqual(session.players.map(player => player.committed), [true, true])
  // 结算反馈后不重复触发超时。
  assert.deepEqual(advanceChoice(definition, 1000), { countdown: false, timeout: false, finished: false })
})

test('反馈结束后进入下一题，最后一题反馈结束后结束活动', () => {
  const definition = parseSlideXML(choiceXml()).activities![0]
  prepareChoice(definition)
  advanceChoice(definition, CHOICE_COUNTDOWN_MS)
  selectChoiceOption(definition, 0, 0)
  advanceChoice(definition, CHOICE_FEEDBACK_MS)
  assert.equal(choiceSession(definition).index, 1)
  assert.equal(choiceSession(definition).state, 'running')
  assert.equal(choiceSession(definition).players[0].combo, 1)
  // 第二题左玩家选对集合并提交，活动结束。
  selectChoiceOption(definition, 0, 0)
  selectChoiceOption(definition, 0, 1)
  commitChoice(definition, 0)
  const events = advanceChoice(definition, CHOICE_FEEDBACK_MS)
  assert.equal(events.finished, true)
  assert.equal(choiceSession(definition).state, 'finished')
  assert.equal(choiceSession(definition).players[0].score, 200)
  assert.equal(choiceSession(definition).players[0].combo, 2)
})

test('暂停/恢复保留阶段、重置清空会话、定义不会被写回', () => {
  const definition = parseSlideXML(choiceXml()).activities![0]
  const saved = JSON.stringify(definition)
  prepareChoice(definition)
  // 从 Ready-Go 暂停，恢复后仍回到 Ready-Go。
  pauseChoice(definition)
  assert.equal(choiceSession(definition).state, 'paused')
  assert.equal(choiceSession(definition).pausedFrom, 'countdown')
  advanceChoice(definition, 10000)
  assert.equal(choiceSession(definition).countdownElapsed, 0)
  resumeChoice(definition)
  assert.equal(choiceSession(definition).state, 'countdown')
  // 答题中暂停，恢复后继续倒计时。
  advanceChoice(definition, CHOICE_COUNTDOWN_MS)
  advanceChoice(definition, 1000)
  const before = choiceSession(definition).remaining
  pauseChoice(definition)
  advanceChoice(definition, 10000)
  assert.equal(choiceSession(definition).remaining, before)
  resumeChoice(definition)
  assert.equal(choiceSession(definition).state, 'running')
  toggleChoiceReview(definition)
  assert.equal(choiceSession(definition).reviewing, true)
  restartChoice(definition)
  assert.equal(choiceSession(definition).state, 'start')
  assert.equal(choiceSession(definition).players[0].score, 0)
  assert.equal(choiceSession(definition).reviewing, false)
  assert.equal(JSON.stringify(definition), saved)
})

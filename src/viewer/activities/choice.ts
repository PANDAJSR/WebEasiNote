import type { ActivityDefinition } from '../../types'

/**
 * 官方 `ChoiceActivityGameFlowController` / `ChoiceQuestionAnswerArea` 的放映规则：
 * - 两位玩家各自拥有一组件 A–D 按钮和提交键；
 * - 单选点击即提交，多选需要手动提交；
 * - 任一方答对立即结束本题并 +100，另一方记为未答；
 * - 双方都提交（且都答错）或计时结束才结束本题；
 * - 每题独立计时，`Interval` 毫秒，最后 3 秒倒计时音。
 */
export type ChoiceState = 'start' | 'countdown' | 'running' | 'paused' | 'finished'
export type ChoiceResult = 'correct' | 'wrong' | 'timeout' | null

export interface ChoicePlayerState {
  selected: number[]
  committed: boolean
  correct: boolean | null
  score: number
  combo: number
  right: number
  wrong: number
  timeouts: number
}

export interface ChoiceSession {
  state: ChoiceState
  /** 暂停前的阶段；从 Ready-Go 暂停后必须回到 Ready-Go 而不是直接开始答题。 */
  pausedFrom: 'countdown' | 'running' | null
  index: number
  /** 当前题剩余时间（毫秒）。 */
  remaining: number
  /** Ready-Go 入场动画已播放的时间（毫秒）。 */
  countdownElapsed: number
  /** 反馈横幅剩余时间（毫秒）。 */
  feedbackRemaining: number
  players: [ChoicePlayerState, ChoicePlayerState]
  result: ChoiceResult
  /** 答对的是哪位玩家（0/1），用于分数弹出。 */
  resultPlayer: 0 | 1 | null
  /** 每次反馈自增，用来重启分数弹出动画。 */
  feedbackSeq: number
  /** 结束页是否正在查看答案。 */
  reviewing: boolean
  /** 当前计时所在整秒，防止重复播放倒计时音。 */
  countdownSecond: number
}

export interface ChoiceAdvanceEvents {
  countdown: boolean
  timeout: boolean
  finished: boolean
}

export const CHOICE_COUNTDOWN_MS = 3600
export const CHOICE_FEEDBACK_MS = 2600

const sessions = new WeakMap<ActivityDefinition, ChoiceSession>()

function player(): ChoicePlayerState {
  return { selected: [], committed: false, correct: null, score: 0, combo: 0, right: 0, wrong: 0, timeouts: 0 }
}

function createSession(): ChoiceSession {
  return {
    state: 'start', pausedFrom: null, index: 0, remaining: 0, countdownElapsed: 0, feedbackRemaining: 0,
    players: [player(), player()], result: null, resultPlayer: null, feedbackSeq: 0,
    reviewing: false, countdownSecond: 0
  }
}

export function choiceSession(definition: ActivityDefinition): ChoiceSession {
  let session = sessions.get(definition)
  if (!session) {
    session = createSession()
    sessions.set(definition, session)
  }
  return session
}

export function resetChoice(definition: ActivityDefinition): ChoiceSession {
  const session = createSession()
  sessions.set(definition, session)
  return session
}

export function choiceCorrectIndexes(definition: ActivityDefinition, index = choiceSession(definition).index): number[] {
  const question = definition.questions?.[index]
  return question ? question.options.flatMap((option, optionIndex) => option.correct ? [optionIndex] : []) : []
}

export function choiceIsMulti(definition: ActivityDefinition, index = choiceSession(definition).index) {
  return choiceCorrectIndexes(definition, index).length > 1
}

function beginQuestion(session: ChoiceSession, definition: ActivityDefinition) {
  session.pausedFrom = null
  session.remaining = definition.choice?.interval || 15000
  session.feedbackRemaining = 0
  session.result = null
  session.resultPlayer = null
  session.countdownSecond = Math.ceil(session.remaining / 1000)
  for (const current of session.players) {
    current.selected = []
    current.committed = false
    current.correct = null
  }
}

/** 点击开始后先播放官方 Ready-Go 入场（约 3.6 秒）。 */
export function prepareChoice(definition: ActivityDefinition): ChoiceSession {
  const session = resetChoice(definition)
  session.state = 'countdown'
  session.countdownElapsed = 0
  return session
}

export function pauseChoice(definition: ActivityDefinition): ChoiceSession {
  const session = choiceSession(definition)
  if (session.state === 'running' || session.state === 'countdown') {
    session.pausedFrom = session.state
    session.state = 'paused'
  }
  return session
}

export function resumeChoice(definition: ActivityDefinition): ChoiceSession {
  const session = choiceSession(definition)
  if (session.state === 'paused') {
    session.state = session.pausedFrom || 'running'
    session.pausedFrom = null
  }
  return session
}

export function restartChoice(definition: ActivityDefinition): ChoiceSession {
  const session = resetChoice(definition)
  session.state = 'start'
  return session
}

function finish(definition: ActivityDefinition, session: ChoiceSession) {
  const questions = definition.questions || []
  session.state = 'finished'
  session.index = Math.max(0, questions.length - 1)
  session.remaining = 0
  session.result = null
  session.resultPlayer = null
  session.reviewing = false
}

function endQuestion(session: ChoiceSession, definition: ActivityDefinition, result: Exclude<ChoiceResult, null>, playerIndex: 0 | 1 | null) {
  const question = definition.questions?.[session.index]
  session.result = result
  session.resultPlayer = playerIndex
  session.feedbackRemaining = CHOICE_FEEDBACK_MS
  session.feedbackSeq += 1
  if (result === 'correct' && playerIndex !== null) {
    const scorer = session.players[playerIndex]
    scorer.score += 100
    scorer.combo += 1
    scorer.right += 1
    const other = session.players[1 - playerIndex]
    other.committed = true
    other.correct = null
    other.selected = []
    other.combo = 0
  }
  if (result === 'timeout') {
    for (const current of session.players) {
      if (!current.committed) {
        current.committed = true
        current.correct = null
        current.timeouts += 1
      }
      current.combo = 0
    }
  }
  if (result === 'wrong' && question) {
    for (const current of session.players) current.combo = 0
  }
}

/** 提交一位玩家的答案；返回本题是否已经结算。 */
export function commitChoice(definition: ActivityDefinition, playerIndex: 0 | 1): ChoiceResult {
  const session = choiceSession(definition)
  if (session.state !== 'running' || session.result) return session.result
  const current = session.players[playerIndex]
  if (!current || current.committed) return session.result
  const answer = choiceCorrectIndexes(definition)
  const selected = new Set(current.selected)
  const correct = selected.size === answer.length && answer.every(index => selected.has(index))
  current.committed = true
  current.correct = correct
  if (correct) {
    endQuestion(session, definition, 'correct', playerIndex)
    return 'correct'
  }
  current.wrong += 1
  if (session.players.every(item => item.committed)) {
    endQuestion(session, definition, 'wrong', null)
    return 'wrong'
  }
  return null
}

/** 单选点击即提交；多选点击只切换选中状态。 */
export function selectChoiceOption(definition: ActivityDefinition, playerIndex: 0 | 1, optionIndex: number): ChoiceResult {
  const session = choiceSession(definition)
  if (session.state !== 'running' || session.result) return session.result
  const current = session.players[playerIndex]
  if (!current || current.committed) return session.result
  if (choiceIsMulti(definition)) {
    current.selected = current.selected.includes(optionIndex)
      ? current.selected.filter(index => index !== optionIndex)
      : [...current.selected, optionIndex].sort((a, b) => a - b)
    return null
  }
  current.selected = [optionIndex]
  return commitChoice(definition, playerIndex)
}

/** 推进计时与反馈；返回需要播放的一次性音效。 */
export function advanceChoice(definition: ActivityDefinition, milliseconds: number): ChoiceAdvanceEvents {
  const session = choiceSession(definition)
  const events: ChoiceAdvanceEvents = { countdown: false, timeout: false, finished: false }
  if (!Number.isFinite(milliseconds) || milliseconds <= 0) return events
  if (session.state === 'countdown') {
    session.countdownElapsed += milliseconds
    if (session.countdownElapsed >= CHOICE_COUNTDOWN_MS) {
      session.state = 'running'
      session.index = 0
      beginQuestion(session, definition)
    }
    return events
  }
  if (session.state !== 'running') return events
  if (session.result) {
    session.feedbackRemaining -= milliseconds
    if (session.feedbackRemaining > 0) return events
    const total = definition.questions?.length || 0
    if (session.index + 1 >= total) {
      finish(definition, session)
      events.finished = true
      return events
    }
    session.index += 1
    beginQuestion(session, definition)
    return events
  }
  const before = session.remaining
  session.remaining = Math.max(0, session.remaining - milliseconds)
  const second = Math.ceil(session.remaining / 1000)
  if (session.remaining > 200 && session.remaining < 3200 && second !== session.countdownSecond) {
    events.countdown = true
  }
  session.countdownSecond = second
  if (before > 0 && session.remaining <= 0) {
    endQuestion(session, definition, 'timeout', null)
    events.timeout = true
  }
  return events
}

export function toggleChoiceReview(definition: ActivityDefinition): ChoiceSession {
  const session = choiceSession(definition)
  session.reviewing = !session.reviewing
  return session
}

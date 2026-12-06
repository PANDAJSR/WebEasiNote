import type { ActivityDefinition } from '../../types'

/**
 * 官方 `ClassifyGameController` 只由 `ClassifyActivityBehaviorController` 在
 * `ClassifyActivityMode.Fighting` 时创建；`SuperClassify` 没有对抗模式。
 *
 * 状态保存在以活动定义为键的 WeakMap 中，只存在于当前文档会话，不写回 XML：
 * `ready`（开始页）→ `readygo`（Ready-Go 过场）→ `playing`（计时/计分/拖放）
 * → `paused`（暂停面板）或 `finished`（成绩排行）。重置回到 `ready`，
 * 但保留玩家序号和历史成绩；官方 `Reset()` 不清空 `PlayerNumber`/`ClassifyActivityRankInfo`。
 */
export type ClassifyStage = 'ready' | 'readygo' | 'playing' | 'paused' | 'finished'

export interface ClassifyRankEntry {
  playerName: string
  score: number
  timeMs: number
  rank: number
  createdAt: number
}

export interface ClassifyComboEvent {
  id: number
  combo: number
}

export interface ClassifyGameSession {
  stage: ClassifyStage
  /** 官方 `ClassifyActivityStartControlConfig.PlayerNumber`，从 1 开始，每完成一局 +1。 */
  playerNumber: number
  score: number
  combo: number
  maxCombo: number
  /** 已累计的进行中时间；`playing` 时还要加上 `startedAt` 到现在的部分。 */
  elapsedMs: number
  startedAt: number | null
  readyGoStartedAt: number | null
  ranks: ClassifyRankEntry[]
  comboEvent: ClassifyComboEvent | null
  completedAt: number | null
}

const sessions = new WeakMap<ActivityDefinition, ClassifyGameSession>()
let comboSequence = 0
let entrySequence = 0

function clock() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now() : Date.now()
}

export function isClassifyFighting(definition: ActivityDefinition) {
  return definition.key === 'Classify' && definition.mode === 'Fighting'
}

export function classifyGame(definition: ActivityDefinition) {
  let session = sessions.get(definition)
  if (!session) {
    session = {
      stage: 'ready', playerNumber: 1, score: 0, combo: 0, maxCombo: 0,
      elapsedMs: 0, startedAt: null, readyGoStartedAt: null, ranks: [],
      comboEvent: null, completedAt: null
    }
    sessions.set(definition, session)
  }
  return session
}

export function classifyPlayerName(session: ClassifyGameSession) {
  return `玩家 ${session.playerNumber}`
}

export function classifyHighestScore(session: ClassifyGameSession) {
  return session.ranks[0]?.score ?? 0
}

/** 官方计时器每 1 秒 tick，显示的 `CurrentTime` 为整秒。 */
export function classifyElapsed(session: ClassifyGameSession, now = clock()) {
  return session.elapsedMs + (session.stage === 'playing' && session.startedAt != null
    ? Math.max(0, now - session.startedAt) : 0)
}

export function classifyClock(milliseconds: number) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000))
  const minutes = Math.floor(seconds / 60)
  return `${String(minutes).padStart(2, '0')} : ${String(seconds % 60).padStart(2, '0')}`
}

function commitElapsed(session: ClassifyGameSession) {
  if (session.startedAt != null) {
    session.elapsedMs += Math.max(0, clock() - session.startedAt)
    session.startedAt = null
  }
}

export function startClassifyReadyGo(definition: ActivityDefinition) {
  const session = classifyGame(definition)
  session.stage = 'readygo'
  session.score = 0
  session.combo = 0
  session.maxCombo = 0
  session.elapsedMs = 0
  session.startedAt = null
  session.readyGoStartedAt = clock()
  session.comboEvent = null
  session.completedAt = null
  return session
}

/** Ready-Go 故事板总长 1.8s + 0.3s；结束后才显示素材并启动 HUD。 */
export const CLASSIFY_READY_GO_MS = 2100

export function beginClassifyPlaying(definition: ActivityDefinition) {
  const session = classifyGame(definition)
  if (session.stage !== 'readygo') return session
  session.stage = 'playing'
  session.readyGoStartedAt = null
  session.startedAt = clock()
  return session
}

export function pauseClassifyGame(definition: ActivityDefinition) {
  const session = classifyGame(definition)
  if (session.stage !== 'playing') return session
  commitElapsed(session)
  session.stage = 'paused'
  return session
}

export function resumeClassifyGame(definition: ActivityDefinition) {
  const session = classifyGame(definition)
  if (session.stage !== 'paused') return session
  session.stage = 'playing'
  session.startedAt = clock()
  return session
}

/**
 * 官方 `ClassifyActivityScoreboardControl.AddScore`：
 * 连击 ≥2 时答对 +12，否则 +10；答错在分数 <5 时清零，否则 -5。
 * `ActivityScoreboardControl.AddScore` 在正分时先递增连击，再触发 `OnCombo`。
 */
export function scoreClassifyDrop(definition: ActivityDefinition, correct: boolean) {
  const session = classifyGame(definition)
  if (session.stage !== 'playing') return session
  if (correct) {
    session.score += session.combo >= 2 ? 12 : 10
    session.combo += 1
    session.maxCombo = Math.max(session.maxCombo, session.combo)
    if (session.combo >= 3) {
      session.comboEvent = { id: ++comboSequence, combo: session.combo }
    }
  } else {
    session.score = session.score < 5 ? 0 : session.score - 5
    session.combo = 0
  }
  return session
}

export function dismissClassifyCombo(definition: ActivityDefinition, id: number) {
  const session = classifyGame(definition)
  if (session.comboEvent?.id === id) session.comboEvent = null
  return session
}

/** 官方 `ClassifyActivityRankItem.CompareTo`：分数降序，同分用时短优先，再按完成顺序。 */
function sortRanks(ranks: ClassifyRankEntry[]) {
  ranks.sort((a, b) => b.score - a.score || a.timeMs - b.timeMs || a.createdAt - b.createdAt)
  ranks.forEach((entry, index) => {
    const previous = ranks[index - 1]
    entry.rank = previous && previous.score === entry.score && previous.timeMs === entry.timeMs
      ? previous.rank : index + 1
  })
}

export function finishClassifyGame(definition: ActivityDefinition) {
  const session = classifyGame(definition)
  if (session.stage === 'finished') return session
  commitElapsed(session)
  session.stage = 'finished'
  session.completedAt = clock()
  // 官方结算使用 `Timer.CurrentTime`（整秒）。同分同秒视为并列。
  const timeMs = Math.floor(session.elapsedMs / 1000) * 1000
  session.ranks.push({
    playerName: classifyPlayerName(session), score: session.score, timeMs,
    rank: 0, createdAt: ++entrySequence
  })
  sortRanks(session.ranks)
  session.playerNumber += 1
  return session
}

/** 官方 Reset：隐藏元素、关闭 HUD、重新显示开始页；保留玩家序号与历史成绩。 */
export function resetClassifyGame(definition: ActivityDefinition) {
  const session = classifyGame(definition)
  session.stage = 'ready'
  session.score = 0
  session.combo = 0
  session.maxCombo = 0
  session.elapsedMs = 0
  session.startedAt = null
  session.readyGoStartedAt = null
  session.comboEvent = null
  session.completedAt = null
  return session
}

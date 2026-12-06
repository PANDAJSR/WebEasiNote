import { useEffect, useReducer, useState } from 'react'
import type { CSSProperties } from 'react'
import type { ActivityDefinition, ActivityElement, SlideElement } from '../../types'
import { ActivityElementRenderer } from './ActivityElementRenderer'
import {
  advanceCompetition, competitionDuration, competitionSession, competitionTiming,
  createCompetitionPlayers, hitCompetitionMaterial
} from '../../viewer/activities/competition'
import { playActivityAudio, startActivityMusic, stopActivityMusic } from '../../viewer/activities/activity-audio'
import { COMPETITION_GAME_TEXT, COMPETITION_TEXT,
  competitionStyles as styles, titleFontSize } from './competition-styles'

const BASE = (import.meta.env?.BASE_URL || '/').replace(/\/?$/, '/')
const competitionAsset = (name: string) => `${BASE}activity-ui/competition/${name}`
const generalAsset = (name: string) => `${BASE}activity-ui/general/${name}`

const DIFFICULTIES = ['Low', 'Medium', 'High'] as const
const DIFFICULTY_LABELS = ['低', '中', '高'] as const
const DIFFICULTY_ARIA = ['简单', '普通', '困难'] as const

const clock = (milliseconds: number) => {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000))
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}

const srOnly: CSSProperties = { position: 'absolute', width: 1, height: 1, overflow: 'hidden',
  clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }

interface Feedback {
  player: number
  correct: boolean
  double: boolean
  value: number
  combo: number
  left: number
  top: number
  at: number
}

function imageStyle(width: number, height: number, left: number, top: number): CSSProperties {
  return { position: 'absolute', left, top, width, height, display: 'block', pointerEvents: 'none' }
}

/** 官方 `ActivityScoreboardControl`：294×120 记分板。 */
function Scoreboard({ score, side, label }: { score: number; side: 'left' | 'right'; label: string }) {
  return <div style={{ position: 'absolute', top: 8, left: side === 'left' ? 20 : 1686, width: 294, height: 120 }}>
    <img src={generalAsset('scoreboardbackground.png')} alt='' draggable={false} style={imageStyle(294, 120, 0, 0)} />
    <span aria-label={label} style={{ position: 'absolute', left: 130, top: 18, width: 100, height: 66,
      lineHeight: '66px', fontSize: 50, fontWeight: 700, color: COMPETITION_GAME_TEXT,
      textShadow: '0 2px 2px rgba(120,70,20,0.65)' }}>{score}</span>
  </div>
}

/** 官方 `GroupCompetitionControlHeader`：左右记分板、中央主题与计时、暂停。 */
function CompetitionHeader({ pair, title, leftScore, rightScore, time, active, onPause }: {
  pair: number; title: string; leftScore: number; rightScore: number; time: string
  active: boolean; onPause: () => void
}) {
  return <div data-competition-header={pair} style={{ position: 'absolute', left: 0, top: 0, width: 1920,
    height: 212, zIndex: 8, pointerEvents: 'none' }}>
    <img src={competitionAsset('groupcompetition_title.png')} alt='' draggable={false}
      style={imageStyle(734, 212, 593, 0)} />
    <span style={{ position: 'absolute', left: 620, top: 8, width: 680, height: 120, display: 'flex',
      alignItems: 'center', justifyContent: 'center', textAlign: 'center', fontSize: titleFontSize(title),
      fontWeight: 700, lineHeight: 1.15, color: COMPETITION_TEXT, overflow: 'hidden',
      overflowWrap: 'anywhere' }}>{title}</span>
    <span style={{ position: 'absolute', left: 831, top: 128, width: 168, height: 66, lineHeight: '66px',
      textAlign: 'center', fontSize: 50, fontWeight: 700, color: COMPETITION_GAME_TEXT,
      textShadow: '0 2px 2px rgba(120,70,20,0.65)' }}>{time}</span>
    <button type='button' aria-label='暂停' title='暂停' disabled={!active} onClick={onPause}
      style={{ ...styles.button, position: 'absolute', left: 1012, top: 130, width: 60, height: 64,
        pointerEvents: 'auto', opacity: active ? 1 : 0.45 }}>
      <img src={generalAsset('pause.png')} alt='' draggable={false} style={{ width: 60, height: 64, display: 'block' }} />
    </button>
    <Scoreboard score={leftScore} side='left' label={`第 ${pair * 2 + 1} 组：${leftScore} 分`} />
    <Scoreboard score={rightScore} side='right' label={`第 ${pair * 2 + 2} 组：${rightScore} 分`} />
  </div>
}

/** 官方 `ActivityReadyGoTimeoutControl`：横条展开 + Ready / Go。 */
function ReadyGo({ elapsed, stageHeight }: { elapsed: number; stageHeight: number }) {
  const bar = elapsed < 180 ? elapsed / 180 * 1920 : elapsed < 1800 ? 1920
    : elapsed < 2100 ? (1 - (elapsed - 1800) / 300) * 1920 : 0
  const ready = elapsed >= 600 && elapsed < 1200
  const go = elapsed >= 1200 && elapsed < 2100
  const centerTop = (stageHeight - 196) / 2
  return <div data-competition-countdown='true' style={{ position: 'absolute', inset: 0, zIndex: 9,
    pointerEvents: 'none', overflow: 'hidden' }}>
    <img src={generalAsset('heidileft.png')} alt='' draggable={false}
      style={{ position: 'absolute', left: 0, top: centerTop, width: bar, height: 98, display: 'block' }} />
    <img src={generalAsset('heidiright.png')} alt='' draggable={false}
      style={{ position: 'absolute', right: 0, top: centerTop + 98, width: bar, height: 98, display: 'block' }} />
    {ready && <img src={generalAsset('ready.png')} alt='Ready' draggable={false}
      style={{ position: 'absolute', left: '50%', top: '50%', width: 522, height: 127,
        marginLeft: -261, marginTop: -64, animation: 'competition-ready-pulse 0.2s ease-in-out infinite' }} />}
    {go && <img src={generalAsset('go.png')} alt='Go' draggable={false}
      style={{ position: 'absolute', left: '50%', top: '50%', width: 262, height: 157,
        marginLeft: -131, marginTop: -78, animation: 'competition-go-pulse 0.2s ease-in-out infinite' }} />}
  </div>
}

function StartScreen({ title, count, setCount, difficulty, setDifficulty, duration, active, onStart }: {
  title: string; count: 2 | 4; setCount: (value: 2 | 4) => void
  difficulty: typeof DIFFICULTIES[number]; setDifficulty: (value: typeof DIFFICULTIES[number]) => void
  duration: number; active: boolean; onStart: () => void
}) {
  const index = DIFFICULTIES.indexOf(difficulty)
  return <div style={{ ...styles.overlay, alignItems: 'center' }}>
    <div style={{ width: 794, animation: 'competition-start-in 0.6s ease-out' }}>
      <div style={{ position: 'relative', width: 794, height: 350 }}>
        <img src={competitionAsset('playbackgroundup.png')} alt='' draggable={false}
          style={{ position: 'absolute', inset: 0, width: 794, height: 350 }} />
        <div style={{ position: 'absolute', left: 30, right: 30, top: 68, height: 170, display: 'flex',
          alignItems: 'center', justifyContent: 'center', textAlign: 'center', fontSize: 64, fontWeight: 700,
          lineHeight: 1.2, color: COMPETITION_TEXT, overflow: 'hidden', overflowWrap: 'anywhere' }}>{title}</div>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 266, textAlign: 'center',
          fontSize: 30, fontWeight: 700, color: '#A77753' }}>游戏时长：{Math.round(duration / 1000)} 秒</div>
      </div>
      <div style={{ position: 'relative', width: 794, height: 242 }}>
        <img src={competitionAsset('playbackgrounddown.png')} alt='' draggable={false}
          style={{ position: 'absolute', inset: 0, width: 794, height: 242 }} />
        <div role='group' aria-label='难度' style={{ position: 'absolute', left: 0, right: 0, top: 20,
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0 }}>
          <span style={{ fontSize: 36, fontWeight: 700, color: COMPETITION_TEXT, marginRight: 8 }}>游戏难度：</span>
          {DIFFICULTIES.map((value, star) => <button type='button' key={value} aria-label={DIFFICULTY_ARIA[star]}
            title={DIFFICULTY_LABELS[star]} aria-pressed={index === star} disabled={!active}
            onClick={() => setDifficulty(value)} style={{ ...styles.button, width: 72, height: 72 }}>
            <img src={generalAsset(star <= index ? 'difficultytype_select.png' : 'difficultytype_unselect.png')}
              alt='' draggable={false} style={{ width: 72, height: 72, display: 'block' }} />
          </button>)}
        </div>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 112, display: 'flex',
          alignItems: 'center', justifyContent: 'center', gap: 0 }}>
          <span style={{ fontSize: 36, fontWeight: 700, color: COMPETITION_TEXT, marginRight: 8 }}>参与人数：</span>
          {([2, 4] as const).map(value => <button type='button' key={value} aria-pressed={count === value}
            aria-label={value === 2 ? '两组' : '四组'} disabled={!active} onClick={() => setCount(value)}
            style={{ ...styles.button, position: 'relative', width: 115, height: 58, marginLeft: value === 4 ? 16 : 0 }}>
            <img src={competitionAsset(count === value ? 'peopleselected.png' : 'peopleunselected.png')}
              alt='' draggable={false} style={{ width: 115, height: 58, display: 'block' }} />
            <span style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center',
              justifyContent: 'center', fontSize: 30, fontWeight: 700,
              color: count === value ? '#AD6D25' : '#EDD6A6' }}>{value}人</span>
          </button>)}
        </div>
      </div>
      <div style={{ textAlign: 'center', marginTop: 34 }}>
        <button type='button' aria-label='开始' title='开始' disabled={!active} onClick={onStart}
          style={{ ...styles.button, width: 130, height: 135, opacity: active ? 1 : 0.5 }}>
          <img src={generalAsset('play.png')} alt='' draggable={false}
            style={{ width: 130, height: 135, display: 'block' }} />
        </button>
      </div>
    </div>
  </div>
}

/** 官方 `ActivityPauseControl`：788×488 暂停面板。 */
function PauseScreen({ active, onResume, onReset }: {
  active: boolean; onResume: () => void; onReset: () => void
}) {
  return <div style={styles.overlay}>
    <div style={{ position: 'relative', width: 788, height: 488,
      animation: 'competition-card-in 0.45s ease-out' }}>
      <img src={generalAsset('pausebackground.png')} alt='' draggable={false}
        style={{ position: 'absolute', inset: 0, width: 788, height: 488 }} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: 24, height: 85, lineHeight: '85px',
        textAlign: 'center', fontSize: 64, fontWeight: 700, color: COMPETITION_TEXT }}>活动暂停</div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 209, display: 'flex',
        alignItems: 'flex-start', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center' }}>
          <button type='button' aria-label='继续' title='继续' disabled={!active} onClick={onResume}
            style={{ ...styles.button, width: 130, height: 135, opacity: active ? 1 : 0.5 }}>
            <img src={generalAsset('play.png')} alt='' draggable={false}
              style={{ width: 130, height: 135, display: 'block' }} />
          </button>
          <div style={{ marginTop: 12, fontSize: 32, fontWeight: 700, color: COMPETITION_TEXT }}>继续</div>
        </div>
        <div style={{ textAlign: 'center', marginLeft: 154 }}>
          <button type='button' aria-label='重新开始' title='重置' disabled={!active} onClick={onReset}
            style={{ ...styles.button, width: 130, height: 135, opacity: active ? 1 : 0.5 }}>
            <img src={generalAsset('reset.png')} alt='' draggable={false}
              style={{ width: 130, height: 135, display: 'block' }} />
          </button>
          <div style={{ marginTop: 12, fontSize: 36, fontWeight: 700, color: COMPETITION_TEXT }}>重置</div>
        </div>
      </div>
    </div>
  </div>
}

function ResultItem({ player, rival, index }: {
  player: { score: number; right: number; wrong: number; maximumCombo: number }
  rival: { score: number }; index: number
}) {
  const win = player.score > rival.score
  const tie = player.score === rival.score
  return <div style={{ position: 'relative', width: 794, height: 488 }}>
    {win && <img src={competitionAsset('victoryspecialeffects.png')} alt='' draggable={false}
      style={{ position: 'absolute', left: '50%', top: -260, width: 506, height: 506, marginLeft: -253,
        animation: 'competition-victory-spin 3s linear infinite' }} />}
    <img src={competitionAsset('resultbackground.png')} alt='' draggable={false}
      style={{ position: 'absolute', inset: 0, width: 794, height: 488 }} />
    <div style={{ position: 'absolute', left: 0, right: 0, top: 50, display: 'flex',
      alignItems: 'center', justifyContent: 'center' }}>
      <img src={generalAsset('score.png')} alt='' draggable={false}
        style={{ width: 96, height: 102, display: 'block' }} />
      <span aria-label={`第 ${index + 1} 组：${player.score} 分`} style={{ fontSize: 64, fontWeight: 700,
        color: COMPETITION_TEXT, height: 85, lineHeight: '85px', marginLeft: 6 }}>{player.score}</span>
    </div>
    {win && <img src={competitionAsset('victory.png')} alt='' draggable={false}
      style={{ position: 'absolute', left: '50%', top: -150, width: 372, height: 198, marginLeft: -186 }} />}
    {tie && <img src={competitionAsset('drew.png')} alt='' draggable={false}
      style={{ position: 'absolute', left: '50%', top: -145, width: 372, height: 186, marginLeft: -186 }} />}
    {tie && <span style={srOnly}>平局</span>}
    <div style={{ position: 'absolute', left: '50%', top: 195, transform: 'translateX(-50%)',
      fontSize: 48, lineHeight: 1.35, color: COMPETITION_TEXT, textAlign: 'left', whiteSpace: 'nowrap' }}>
      <div>答对题目：{player.right} 个</div>
      <div style={{ marginTop: 16 }}>答错题目：{player.wrong} 个</div>
      <div style={{ marginTop: 16 }}>最高连击：{player.maximumCombo} 个</div>
    </div>
  </div>
}

function ResultScreen({ players, pair, active, onReset, onAnswers }: {
  players: ReturnType<typeof competitionSession>['players']; pair: number; active: boolean
  onReset: () => void; onAnswers: () => void
}) {
  const left = players[pair * 2]
  const right = players[pair * 2 + 1]
  if (!left || !right) return null
  return <div style={{ position: 'absolute', left: pair * 1920, top: 0, width: 1920, height: '100%',
    zIndex: 10, background: '#00000080', pointerEvents: 'auto' }}>
    <div style={{ position: 'absolute', left: '50%', top: 200, transform: 'translateX(-50%)',
      display: 'flex', gap: 166, animation: 'competition-card-in 0.5s ease-out' }}>
      <ResultItem player={left} rival={right} index={pair * 2} />
      <ResultItem player={right} rival={left} index={pair * 2 + 1} />
    </div>
    <div style={{ position: 'absolute', left: '50%', top: 200 + 488 + 34, transform: 'translateX(-50%)',
      display: 'flex', gap: 40 }}>
      <button type='button' aria-label='查看答案' title='查看答案' disabled={!active} onClick={onAnswers}
        style={{ ...styles.button, width: 130, height: 135 }}>
        <img src={generalAsset('result.png')} alt='' draggable={false}
          style={{ width: 130, height: 135, display: 'block' }} />
      </button>
      <button type='button' aria-label='重新开始' title='重置' disabled={!active} onClick={onReset}
        style={{ ...styles.button, width: 130, height: 135 }}>
        <img src={generalAsset('reset.png')} alt='' draggable={false}
          style={{ width: 130, height: 135, display: 'block' }} />
      </button>
    </div>
  </div>
}

function AnswerRow({ text, correct }: { text: string; correct: boolean }) {
  return <div style={{ position: 'relative', width: 600, height: 98, marginBottom: 4 }}>
    <img src={competitionAsset('answersitem.png')} alt='' draggable={false}
      style={{ position: 'absolute', inset: 0, width: 600, height: 98 }} />
    <div style={{ position: 'absolute', left: 20, right: 20, top: 0, height: 90, display: 'flex',
      alignItems: 'center', justifyContent: 'center', fontSize: 48, color: COMPETITION_TEXT,
      overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{text}</div>
    <img src={generalAsset(correct ? 'answerright.png' : 'answerwrong.png')} alt=''
      draggable={false} style={{ position: 'absolute', right: 30, top: 31, width: 46, height: 35 }} />
  </div>
}

/** 官方 `GroupCompetitionControlFinishedControl`：答题详情与题库切换。 */
function AnswersScreen({ definition, players, pair, onBack, onReset }: {
  definition: ActivityDefinition; players: ReturnType<typeof competitionSession>['players']
  pair: number; onBack: () => void; onReset: () => void
}) {
  const [tab, setTab] = useState<'title' | 'answer'>('title')
  const items = definition.competition?.items || []
  const title = definition.competition?.title || '分组竞争'
  const left = players[pair * 2]
  const right = players[pair * 2 + 1]
  const correctItems = items.filter(item => item.correct)
  const wrongItems = items.filter(item => !item.correct)
  return <div style={{ position: 'absolute', left: pair * 1920, top: 0, width: 1920, height: '100%',
    zIndex: 10, background: '#00000080', pointerEvents: 'auto' }}>
    <div style={{ position: 'absolute', left: '50%', top: 30, transform: 'translateX(-50%)', width: 1344,
      height: 929, animation: 'competition-card-in 0.45s ease-out' }}>
      <img src={competitionAsset('answersbackground.png')} alt='' draggable={false}
        style={{ position: 'absolute', inset: 0, width: 1344, height: 929 }} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: 12, maxHeight: 86, textAlign: 'center',
        fontSize: titleFontSize(title), fontWeight: 700, color: COMPETITION_TEXT }}>{title}</div>
      <div style={{ position: 'absolute', left: 36, right: 36, top: 174, bottom: 160, overflow: 'hidden' }}>
        {tab === 'title'
          ? <div style={{ display: 'flex', height: '100%' }}>
            <div style={{ flex: 1, overflow: 'auto' }}>
              <div style={{ display: 'flex', alignItems: 'center', marginBottom: 20 }}>
                <img src={generalAsset('answerright.png')} alt='' draggable={false}
                  style={{ width: 46, height: 35 }} />
                <span style={{ marginLeft: 20, fontSize: 44, fontWeight: 700, color: COMPETITION_TEXT }}>正确答案</span>
              </div>
              {correctItems.map(item => <AnswerRow key={item.id} text={item.text} correct />)}
            </div>
            <div style={{ flex: 1, overflow: 'auto' }}>
              <div style={{ display: 'flex', alignItems: 'center', marginBottom: 20 }}>
                <img src={generalAsset('answerwrong.png')} alt='' draggable={false}
                  style={{ width: 46, height: 35 }} />
                <span style={{ marginLeft: 20, fontSize: 44, fontWeight: 700, color: COMPETITION_TEXT }}>错误答案</span>
              </div>
              {wrongItems.map(item => <AnswerRow key={item.id} text={item.text} correct={false} />)}
            </div>
          </div>
          : <div style={{ display: 'flex', height: '100%' }}>
            {[left, right].filter(Boolean).map((player, side) => {
              const answered = player.drops.filter(drop => drop.hit)
              return <div key={side} style={{ flex: 1, overflow: 'auto' }}>
                <div style={{ textAlign: 'center', fontSize: 34, fontWeight: 700, marginBottom: 18,
                  color: COMPETITION_TEXT }}>第 {pair * 2 + side + 1} 组 · 答对 {player.right} 个，答错 {player.wrong} 个</div>
                {answered.length ? answered.map(drop => <AnswerRow key={drop.id} text={drop.text}
                  correct={drop.correct} />)
                  : <div style={{ textAlign: 'center', fontSize: 34, color: COMPETITION_TEXT }}>未答题</div>}
              </div>
            })}
          </div>}
      </div>
      <div style={{ position: 'absolute', left: '50%', bottom: 18, transform: 'translateX(-50%)',
        display: 'flex', alignItems: 'center' }}>
        <button type='button' aria-label='题库' aria-pressed={tab === 'title'} onClick={() => setTab('title')}
          style={{ ...styles.button, width: 256, height: 81 }}>
          <img src={generalAsset(tab === 'title' ? 'titleselected.png' : 'titleunselected.png')} alt=''
            draggable={false} style={{ width: tab === 'title' ? 256 : 121, height: tab === 'title' ? 81 : 28,
              display: 'block', margin: '0 auto' }} />
        </button>
        <button type='button' aria-label='答题情况' aria-pressed={tab === 'answer'} onClick={() => setTab('answer')}
          style={{ ...styles.button, width: 256, height: 81 }}>
          <img src={generalAsset(tab === 'answer' ? 'answerselected.png' : 'answerunselected.png')} alt=''
            draggable={false} style={{ width: tab === 'answer' ? 256 : 121, height: tab === 'answer' ? 81 : 28,
              display: 'block', margin: '0 auto' }} />
        </button>
      </div>
    </div>
    <div style={{ position: 'absolute', right: 94, top: '50%', transform: 'translateY(-50%)',
      display: 'flex', flexDirection: 'column', gap: 40 }}>
      <button type='button' aria-label='返回' title='返回' onClick={onBack}
        style={{ ...styles.button, width: 130, height: 135 }}>
        <img src={generalAsset('buttonback_normal.png')} alt='' draggable={false}
          style={{ width: 130, height: 134, display: 'block' }} />
      </button>
      <button type='button' aria-label='重新开始' title='重置' onClick={onReset}
        style={{ ...styles.button, width: 130, height: 135 }}>
        <img src={generalAsset('reset.png')} alt='' draggable={false}
          style={{ width: 130, height: 135, display: 'block' }} />
      </button>
    </div>
  </div>
}

function MaterialVisual({ element, text, resourceMap }: {
  element?: ActivityElement; text: string; resourceMap: Record<string, string>
}) {
  if (!element) return <span style={{ fontSize: 40, fontWeight: 700, color: COMPETITION_TEXT,
    textAlign: 'center', lineHeight: 1.15 }}>{text}</span>
  const size = Math.min(240 / Math.max(1, element.width), 240 / Math.max(1, element.height))
  return <div style={{ position: 'relative', width: element.width * size, height: element.height * size,
    pointerEvents: 'none' }}>
    <ActivityElementRenderer element={{ ...element, x: 0, y: 0 } as ActivityElement} scale={size}
      resourceMap={resourceMap} slideIndex={0} currentIndex={0} isEditMode={false} />
  </div>
}

function ComboBadge({ combo }: { combo: number }) {
  const digits = String(combo).slice(-2).split('')
  return <div style={{ display: 'flex', alignItems: 'center', animation: 'competition-combo-in 0.2s ease-out' }}>
    <img src={generalAsset('multiplecombos.png')} alt='' draggable={false}
      style={{ width: 256, height: 58, display: 'block' }} />
    <div style={{ display: 'flex', marginLeft: -8 }}>
      {digits.map((digit, index) => <img key={index} src={generalAsset(`combos${digit}.png`)} alt=''
        draggable={false} style={{ width: 56, height: 78, display: 'block' }} />)}
    </div>
  </div>
}

export function CompetitionActivity({ definition, elements, resourceMap, active, width, height }: {
  definition: ActivityDefinition; elements: SlideElement[]; resourceMap: Record<string, string>; active: boolean
  width: number; height: number
}) {
  const session = competitionSession(definition)
  const [count, setCount] = useState<2 | 4>(() => session.players.length === 4 ? 4 : 2)
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [answers, setAnswers] = useState(false)
  const [, refresh] = useReducer(value => value + 1, 0)
  const config = definition.competition!
  const title = config.title || '分组竞争'
  const pairs = session.players.length === 4 || (!session.players.length && count === 4) ? 2 : 1
  // 官方单套头部最小宽度 1920，四人时两套双人场地并排。
  const factor = width / (1920 * pairs)
  const stageHeight = height / factor

  useEffect(() => {
    const pause = () => {
      if (session.state === 'running') { session.state = 'paused'; stopActivityMusic(); refresh() }
    }
    if (!active) pause()
    window.addEventListener('blur', pause)
    document.addEventListener('visibilitychange', pause)
    return () => {
      pause(); stopActivityMusic()
      window.removeEventListener('blur', pause)
      document.removeEventListener('visibilitychange', pause)
    }
  }, [active, definition])

  useEffect(() => {
    if (!active || session.state !== 'running') return
    let last = performance.now()
    const timer = window.setInterval(() => {
      const now = performance.now()
      advanceCompetition(session, now - last)
      last = now
      refresh()
    }, 50)
    return () => window.clearInterval(timer)
  }, [active, session.state, definition])

  useEffect(() => {
    if (session.state === 'finished') {
      stopActivityMusic()
      playActivityAudio(definition, 'Victory')
    }
    // 只在状态切换时触发，不在每帧计时刷新时重复播放。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.state])

  useEffect(() => {
    if (!feedback) return
    const timer = window.setTimeout(() => setFeedback(null), 800)
    return () => window.clearTimeout(timer)
  }, [feedback])

  const start = () => {
    session.players = createCompetitionPlayers(config, count)
    session.elapsed = 0
    session.countdown = 3000
    session.state = 'running'
    setAnswers(false)
    setFeedback(null)
    playActivityAudio(definition, 'Button')
    playActivityAudio(definition, 'ReadyGo')
    startActivityMusic(definition, 'GameBack', 0.35)
    refresh()
  }
  const reset = () => {
    session.players = []; session.elapsed = 0; session.countdown = 0; session.state = 'ready'
    stopActivityMusic()
    setFeedback(null); setAnswers(false); refresh()
  }
  const resume = () => {
    if (!active) return
    session.state = 'running'
    startActivityMusic(definition, 'GameBack', 0.35)
    refresh()
  }
  const pause = () => {
    if (session.state !== 'running') return
    session.state = 'paused'
    stopActivityMusic()
    refresh()
  }
  const timing = competitionTiming[session.difficulty]
  const duration = (config.items.length - 1) * timing.interval + timing.drop
  const time = clock(session.players.length ? competitionDuration(session) - session.elapsed : duration)
  const elementById = new Map(elements.filter((element): element is ActivityElement =>
    element.type === 'activity').map(element => [element.id, element]))

  return <section style={styles.panel} aria-label='分组竞争' data-activity-canvas='GroupCompetition'
    data-activity-control='true' data-prevent-swipe='true' onClick={event => event.stopPropagation()}
    onPointerDown={event => event.stopPropagation()}>
    <style>{`
      @keyframes competition-start-in { from { opacity: 0; transform: translateY(-1080px); } 60% { opacity: 1; transform: translateY(0); } 80% { transform: translateY(-20px); } to { transform: translateY(0); } }
      @keyframes competition-card-in { from { opacity: 0; transform: translateY(-900px); } 70% { opacity: 1; transform: translateY(0); } 85% { transform: translateY(-20px); } to { transform: translateY(0); } }
      @keyframes competition-ready-pulse { 0%,100% { transform: scale(1); } 50% { transform: scale(1.06); } }
      @keyframes competition-go-pulse { 0%,100% { transform: scale(1); } 50% { transform: scale(1.11); } }
      @keyframes competition-score-float { from { opacity: 1; transform: translate(-50%, 0); } to { opacity: 0; transform: translate(-50%, -140px); } }
      @keyframes competition-combo-in { from { opacity: 0; transform: translateY(20px); } to { opacity: 1; transform: translateY(0); } }
      @keyframes competition-victory-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
      @keyframes competition-wrong-shake { 0%,100% { transform: translateX(0); } 25% { transform: translateX(-8px); } 75% { transform: translateX(8px); } }
    `}</style>
    <div style={{ ...styles.stage, width: 1920 * pairs, height: stageHeight,
      transform: `scale(${factor})`, transformOrigin: 'top left' }}>
      {Array.from({ length: pairs }, (_, pair) => {
        const leftPlayer = session.players[pair * 2]
        const rightPlayer = session.players[pair * 2 + 1]
        return <div key={pair} data-competition-pair={pair}
          style={{ ...styles.pair, width: 1920, left: pair * 1920 }}>
          <img src={competitionAsset('partingline.png')} alt='' draggable={false}
            style={{ position: 'absolute', left: 954, top: 0, width: 12, height: stageHeight, zIndex: 4 }} />
          {session.state !== 'ready' && leftPlayer && rightPlayer && <CompetitionHeader pair={pair} title={title}
            leftScore={leftPlayer.score} rightScore={rightPlayer.score} time={time}
            active={active && session.state === 'running' && !session.countdown} onPause={pause} />}
          {[0, 1].map(side => {
            const playerIndex = pair * 2 + side
            const player = session.players[playerIndex]
            return <div key={side} style={{ position: 'absolute', left: side * 960, top: 0, width: 960,
              height: stageHeight, overflow: 'hidden', zIndex: 5 }}>
              {!session.countdown && player?.drops.map((item, index) => {
                const progress = (session.elapsed - index * timing.interval) / timing.drop
                if (item.hit || progress < 0 || progress >= 1) return null
                const top = progress * (stageHeight + 240) - 240
                const left = index % 2 ? 600 : 120
                const hit = () => {
                  const before = player.score
                  if (!hitCompetitionMaterial(session, playerIndex, index)) return
                  const delta = player.score - before
                  playActivityAudio(definition, item.correct ? 'CheckAnswer_True' : 'CheckAnswer_Wrong')
                  setFeedback({ player: playerIndex, correct: item.correct, double: item.double,
                    value: delta, combo: player.combo, left: side * 960 + left, top, at: performance.now() })
                  refresh()
                }
                return <button type='button' key={item.id}
                  style={{ ...styles.button, position: 'absolute', left, top, width: 240, height: 240,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    filter: 'drop-shadow(0 6px 8px rgba(0,0,0,0.25))' }}
                  aria-label={item.text || '素材'} disabled={!active || session.state !== 'running'}
                  data-competition-item={item.id} data-competition-player={playerIndex}
                  onPointerDown={event => { if (event.button === 0 && active) { event.preventDefault(); hit() } }}
                  onClick={hit}>
                  <MaterialVisual element={elementById.get(item.id)} text={item.text} resourceMap={resourceMap} />
                  {item.double && <img src={competitionAsset('doublescore.png')} alt='双倍'
                    draggable={false} style={{ position: 'absolute', right: 0, top: -60, width: 90, height: 76 }} />}
                </button>
              })}
              {player && !session.countdown && player.combo >= 3 && session.state === 'running'
                && <div style={{ position: 'absolute', left: 960 / 2, top: 232, transform: 'translateX(-50%)',
                  zIndex: 6 }}><ComboBadge combo={player.combo} /></div>}
            </div>
          })}
          {feedback && Math.floor(feedback.player / 2) === pair && <div key={feedback.at} role='status'
            style={{ position: 'absolute', left: feedback.left + 120, top: feedback.top + 90, zIndex: 7,
              textAlign: 'center', pointerEvents: 'none', animation: 'competition-score-float 0.8s ease-out forwards' }}>
            <div style={{ fontSize: 60, fontWeight: 800, color: feedback.correct ? '#FFEB51' : '#FF0000',
              textShadow: '0 2px 3px rgba(90,50,10,0.6)' }}>{feedback.value > 0 ? '+' : ''}{feedback.value}</div>
            {feedback.correct && feedback.double && <div style={{ fontSize: 30, fontWeight: 700, color: '#FFEB51' }}>双倍</div>}
          </div>}
        </div>
      })}
      {!!session.countdown && session.state === 'running'
        && <ReadyGo elapsed={3000 - session.countdown} stageHeight={stageHeight} />}
      {session.state === 'ready' && <StartScreen title={title} count={count} setCount={setCount}
        difficulty={session.difficulty} setDifficulty={value => { session.difficulty = value; refresh() }}
        duration={duration} active={active} onStart={start} />}
      {session.state === 'paused' && <PauseScreen active={active} onResume={resume} onReset={reset} />}
      {session.state === 'finished' && !answers && Array.from({ length: pairs }, (_, pair) =>
        <ResultScreen key={pair} players={session.players} pair={pair} active={active}
          onReset={reset} onAnswers={() => setAnswers(true)} />)}
      {session.state === 'finished' && answers && Array.from({ length: pairs }, (_, pair) =>
        <AnswersScreen key={pair} definition={definition} players={session.players} pair={pair}
          onBack={() => setAnswers(false)} onReset={reset} />)}
    </div>
  </section>
}

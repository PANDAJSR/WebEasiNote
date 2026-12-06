import { useEffect, useReducer, useState } from 'react'
import type { CSSProperties } from 'react'
import type { ActivityDefinition } from '../../types'
import type { ActivityQuestion } from '../../enbx/activities/question-config'
import {
  advanceChoice, choiceCorrectIndexes, choiceIsMulti, choiceSession, commitChoice,
  CHOICE_FEEDBACK_MS, pauseChoice, prepareChoice, restartChoice, resumeChoice,
  selectChoiceOption, toggleChoiceReview
} from '../../viewer/activities/choice'
import { playActivityAudio, startActivityMusic, stopActivityMusic } from '../../viewer/activities/activity-audio'

const BASE = (import.meta.env?.BASE_URL || '/').replace(/\/?$/, '/')
const choiceAsset = (name: string) => `${BASE}activity-ui/choice/${name}`
const generalAsset = (name: string) => `${BASE}activity-ui/general/${name}`

const BROWN = '#8C5233'
const GAME_TEXT = '#FBFFEE'
const JUDGE_TEXT = '#8E5333'
const FONT = '"Microsoft YaHei", "Microsoft YaHei UI", sans-serif'

const OPTION_LETTERS = ['A', 'B', 'C', 'D']
const OPTION_IMAGES = ['ic_a_normal.png', 'ic_b_normal.png', 'ic_c_normal.png', 'ic_d_normal.png']
const OPTION_PRESSED_IMAGES = ['ic_a_pressed.png', 'ic_b_pressed.png', 'ic_c_pressed.png', 'ic_d_pressed.png']
const CHINESE_NUMBERS = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十',
  '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十']

function chineseNumber(value: number) {
  return CHINESE_NUMBERS[value - 1] || String(value)
}

function headUrl(definition: ActivityDefinition, resourceMap: Record<string, string>, side: 0 | 1) {
  const assets = definition.choiceAssets
  const id = side === 0 ? assets?.leftHeadLarge : assets?.rightHeadLarge
  return id ? resourceMap[id] : undefined
}

/** 官方只有结束页“查看答案”的答题详情使用小头像。 */
function headSmallUrl(definition: ActivityDefinition, resourceMap: Record<string, string>, side: 0 | 1) {
  const assets = definition.choiceAssets
  const id = side === 0 ? assets?.leftHeadSmall : assets?.rightHeadSmall
  return id ? resourceMap[id] : undefined
}

function imageUrl(resourceMap: Record<string, string>, id: string | undefined) {
  return id ? resourceMap[id] : undefined
}

const overlayStyle: CSSProperties = {
  position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'auto',
  fontFamily: FONT, color: BROWN, userSelect: 'none'
}

/** 官方 `ChoiceActivityDisplayHeader`：左右头像、分数板与中间双向进度条。 */
function ChoiceHeader({ definition, resourceMap, scores, maxScore, plus }: {
  definition: ActivityDefinition; resourceMap: Record<string, string>; scores: [number, number]
  maxScore: number; plus: 0 | 1 | null
}) {
  const columns = [80, 80, 30, 182, 1176, 182, 30, 80, 80]
  const left = columns[0] + columns[1] + columns[2] + columns[3]
  const center = columns[4]
  return <div style={{ position: 'absolute', left: 0, top: 0, width: 1920, height: 239 }}>
    {[0, 1].map(side => {
      const url = headUrl(definition, resourceMap, side as 0 | 1)
      const cellLeft = side === 0 ? columns[0] : 1920 - columns[7] - columns[8]
      return <div key={side} style={{ position: 'absolute', left: cellLeft, top: 35, width: 80, height: 120,
        display: 'flex', alignItems: 'center', justifyContent: 'center', paddingBottom: 10, boxSizing: 'border-box' }}>
        {url && <img src={url} alt='' draggable={false} style={{ maxWidth: 80, maxHeight: 110, objectFit: 'contain' }} />}
      </div>
    })}
    {[0, 1].map(side => {
      const cellLeft = side === 0 ? left - 182 : left + center
      return <div key={side} style={{ position: 'absolute', left: cellLeft, top: 35, width: 182, height: 120 }}>
        <div style={{ position: 'absolute', left: 0, top: 23, width: 182, height: 74 }}>
          <img src={choiceAsset('scoreboardbackground.png')} alt='' draggable={false}
            style={{ width: 182, height: 'auto', display: 'block' }} />
        </div>
        <span key={plus === side ? `plus-${scores[side]}` : `score-${side}`}
          style={{ position: 'absolute', left: 90, top: 31, width: 100, height: 66, lineHeight: '66px',
            fontSize: 36, fontWeight: 700, color: GAME_TEXT, textAlign: 'left',
            animation: plus === side ? 'choice-score-pop 0.3s ease' : undefined }}>
          {scores[side]}
        </span>
        {plus === side && <span key={`plus-float-${scores[side]}`} aria-hidden='true'
          style={{ position: 'absolute', left: 60, top: 10, fontSize: 34, fontWeight: 700, color: '#FFEB51',
            animation: 'choice-plus 0.3s ease forwards' }}>+100</span>}
      </div>
    })}
    <div style={{ position: 'absolute', left: left + (center - 1125) / 2, top: 35, width: 1125, height: 38,
      marginTop: 9, borderRadius: 19, background: 'rgba(255,255,255,0.9)',
      boxShadow: '0 2px 8px rgba(0,0,0,0.18)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      {[0, 1].map(side => {
        const percent = Math.max(0, Math.min(1, scores[side] / Math.max(1, maxScore)))
        return <div key={side} style={{ position: 'relative', width: 558, height: 32, borderRadius: side === 0 ? '16px 0 0 16px' : '0 16px 16px 0',
          marginLeft: side === 1 ? 3 : 0, overflow: 'hidden',
          background: 'linear-gradient(#E1F2FA 0%, #B8CED9 50%, #C4CFDA 100%)' }}>
          <div style={{ position: 'absolute', top: 0, bottom: 0, width: `${percent * 100}%`, [side === 0 ? 'right' : 'left']: 0,
            background: side === 0
              ? 'linear-gradient(135deg, #E61728 0%, #FF3826 10%, #FFAA00 100%)'
              : 'linear-gradient(135deg, #18CEF2 0%, #1861F3 90%, #174BE6 100%)' }} />
          <div style={{ position: 'absolute', inset: 0,
            background: side === 0
              ? 'linear-gradient(#80FFFFFF 0%, #00FFFFFF 50%, #34800000 100%)'
              : 'linear-gradient(#66FFFFFF 0%, #00FFFFFF 50%, #4D005580 100%)' }} />
        </div>
      })}
    </div>
  </div>
}

/** 官方 `ChoiceQuestionContentControl` + `ChoiceOptionsControl` 的题面板与答题按钮。 */
function QuestionStage({ question, index, multi, remaining, players, result, correctIndexes,
  state, onPause, onOption, onSubmit }: {
  question: ActivityQuestion; index: number; multi: boolean; remaining: number
  players: ReturnType<typeof choiceSession>['players']
  result: ReturnType<typeof choiceSession>['result']; correctIndexes: number[]
  state: ReturnType<typeof choiceSession>['state']
  onPause: () => void; onOption: (player: 0 | 1, option: number) => void; onSubmit: (player: 0 | 1) => void
}) {
  const seconds = Math.ceil(Math.max(0, remaining) / 1000)
  const warning = remaining <= 3000 && remaining > 200
  const answering = state === 'running' && !result
  const optionStyle = (player: 0 | 1, optionIndex: number): CSSProperties => {
    const current = players[player]
    const selected = current.selected.includes(optionIndex)
    const wrong = current.correct === false && selected && !multi
    return {
      width: 120, height: 120, padding: 0, border: 'none', background: 'transparent',
      cursor: answering && !current.committed ? 'pointer' : 'default',
      opacity: current.committed && !wrong ? 0.5 : 1,
      transform: selected ? 'scale(0.94)' : undefined,
      transition: 'transform 90ms ease, opacity 150ms ease'
    }
  }
  return <>
    <div style={{ position: 'absolute', left: 260, top: 306, width: 1400, height: 560 }}>
      <img src={choiceAsset('questionpanel.png')} alt='' draggable={false}
        style={{ position: 'absolute', inset: 0, width: 1400, height: 560 }} />
      <div style={{ position: 'absolute', left: 550, top: 28, width: 300, height: 64,
        display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <span style={{ width: 160, textAlign: 'right', fontSize: 48, fontWeight: 700,
          color: warning ? '#FB6621' : BROWN,
          animation: warning ? 'choice-timer-pulse 0.5s ease-in-out infinite' : undefined }}>
          {seconds}s
        </span>
        <button type='button' aria-label='暂停活动' onClick={onPause}
          style={{ width: 60, height: 64, marginLeft: 32, padding: 0, border: 'none', background: 'transparent', cursor: 'pointer' }}>
          <img src={choiceAsset('suspendnormal.png')} alt='' draggable={false} style={{ width: 60, height: 64, objectFit: 'contain' }} />
        </button>
      </div>
      <div style={{ position: 'absolute', left: 60, top: 0, width: 1280 }}>
        <div style={{ position: 'relative', height: 300, marginTop: 140 }}>
          {multi && <span style={{ position: 'absolute', left: 0, top: -6, width: 132, height: 51,
            border: '4px solid #00C881', borderRadius: 3, color: '#00C881', fontSize: 36, fontWeight: 700,
            display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box' }}>多选题</span>}
          <div style={{ position: 'absolute', left: 0, right: 60, top: 0, maxHeight: 300,
            overflow: 'hidden', color: '#000000', fontSize: 40, lineHeight: 1.25, whiteSpace: 'pre-wrap' }}>
            {multi ? '              ' : ''}{index + 1}、{question.text}
          </div>
        </div>
        <div style={{ position: 'absolute', left: 0, top: 308, width: 1280, height: 192,
          display: 'grid', gridTemplateColumns: '1fr 1fr', gridTemplateRows: '1fr 1fr' }}>
          {question.options.slice(0, 4).map((option, optionIndex) => {
            const row = Math.floor(optionIndex / 2)
            const column = optionIndex % 2
            const highlighted = result !== null && correctIndexes.includes(optionIndex)
            return <div key={option.id} style={{ position: 'relative', gridColumn: column + 1, gridRow: row + 1,
              marginTop: row === 0 ? 10 : 0, marginBottom: row === 1 ? 10 : 0,
              marginLeft: 40, marginRight: column === 1 ? 30 : 0,
              display: 'flex', alignItems: 'center', boxSizing: 'border-box', overflow: 'hidden' }}>
              <span style={{ fontSize: 40, color: highlighted ? '#00C881' : '#000000', whiteSpace: 'pre' }}>
                {OPTION_LETTERS[optionIndex]}、
              </span>
              <span style={{ fontSize: 40, lineHeight: 1.2, color: highlighted ? '#00C881' : '#000000',
                whiteSpace: 'pre-wrap', overflow: 'hidden', maxHeight: 76 }}>{option.text}</span>
            </div>
          })}
        </div>
      </div>
    </div>
    {[0, 1].map(player => {
      const current = players[player]
      const canAnswer = answering && !current.committed
      const multiError = current.correct === false && multi
      return <div key={player} style={{ position: 'absolute', left: player === 0 ? 0 : 960, top: 866, width: 960, height: 214 }}>
        <div style={{ position: 'absolute', bottom: 80, left: player === 0 ? 280 : undefined,
          right: player === 1 ? 280 : undefined, width: 570, height: 120,
          display: 'flex', alignItems: 'center' }}>
          {question.options.slice(0, 4).map((option, optionIndex) => {
            const selected = current.selected.includes(optionIndex)
            const wrong = current.correct === false && selected && !multi
            const src = wrong ? choiceAsset('btn_option_error.png')
              : selected ? choiceAsset(OPTION_PRESSED_IMAGES[optionIndex]) : choiceAsset(OPTION_IMAGES[optionIndex])
            return <button key={option.id} type='button' aria-label={`玩家${player + 1}选择${OPTION_LETTERS[optionIndex]}`}
              aria-pressed={selected} disabled={!canAnswer} onClick={() => onOption(player as 0 | 1, optionIndex)}
              style={{ ...optionStyle(player as 0 | 1, optionIndex),
                margin: optionIndex === 0 ? '0 15px 0 0' : optionIndex === 3 ? '0 0 0 15px' : '0 15px' }}>
              <img src={src} alt='' draggable={false} style={{ width: 120, height: 120, display: 'block' }} />
            </button>
          })}
        </div>
        <div style={{ position: 'absolute', bottom: 80, width: 200, height: 120,
          left: player === 0 ? 50 : undefined, right: player === 1 ? 50 : undefined }}>
          {multi && <button type='button' aria-label={`玩家${player + 1}提交答案`}
            disabled={!canAnswer} onClick={() => onSubmit(player as 0 | 1)}
            style={{ width: 200, height: 120, padding: 0, border: 'none', background: 'transparent',
              cursor: canAnswer ? 'pointer' : 'default', opacity: current.committed && !multiError ? 0.5 : 1 }}>
            <img src={multiError ? choiceAsset('btn_enter_error.png') : choiceAsset('ic_enter_normal.png')}
              alt='' draggable={false} style={{ width: 200, height: 120, display: 'block' }} />
          </button>}
        </div>
      </div>
    })}
  </>
}

function StartScreen({ definition, onStart }: { definition: ActivityDefinition; onStart: () => void }) {
  const questions = definition.questions?.length || 0
  const interval = Math.round((definition.choice?.interval || 15000) / 1000)
  return <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.5)' }}>
    <div style={{ position: 'absolute', left: (1920 - 788) / 2, top: 296, width: 788, height: 488 }}>
      <img src={generalAsset('playbackground.png')} alt='' draggable={false}
        style={{ position: 'absolute', inset: 0, width: 788, height: 488 }} />
      <div style={{ position: 'absolute', left: 26, top: 32, width: 736, height: 296,
        display: 'flex', flexDirection: 'column' }}>
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center',
          overflow: 'hidden', padding: '0 18px' }}>
          <span style={{ fontSize: 64, fontWeight: 700, color: BROWN, textAlign: 'center',
            whiteSpace: 'pre-wrap', lineHeight: 1.2 }}>{definition.choice?.title || '答题比赛'}</span>
        </div>
        <div style={{ height: 52, marginBottom: 28, textAlign: 'center', fontSize: 30, fontWeight: 700, color: '#A77753' }}>
          共 {questions} 题
        </div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 68, textAlign: 'center',
        fontSize: 36, fontWeight: 700, color: BROWN }}>每题时间：{interval} 秒</div>
    </div>
    <button type='button' aria-label='开始答题' onClick={onStart}
      style={{ position: 'absolute', left: (1920 - 276) / 2, top: 818, width: 276, height: 286,
        padding: 0, border: 'none', background: 'transparent', cursor: 'pointer',
        animation: 'choice-start-pop 0.5s ease' }}>
      <img src={generalAsset('play.png')} alt='' draggable={false} style={{ width: 276, height: 286, display: 'block' }} />
    </button>
  </div>
}

/** 官方 `ChoiceActivityReadyGoControl`：上下 Heidi 横幅 + Ready / Go 动画。 */
function ReadyGo({ elapsed, questionCount }: { elapsed: number; questionCount: number }) {
  const strip = elapsed < 300 ? elapsed / 300 : elapsed > 3300 ? Math.max(0, (3600 - elapsed) / 300) : 1
  const ready = elapsed >= 600 && elapsed < 1200
  const go = elapsed >= 1200 && elapsed < 1800
  const textOpacity = elapsed >= 2100 && elapsed < 3000 ? Math.min(1, (elapsed - 2100) / 250, (3000 - elapsed) / 300) : 0
  return <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
    <div style={{ position: 'absolute', left: 0, top: (1080 - 196) / 2, width: 1920, height: 196 }}>
      <img src={choiceAsset('heidileft.png')} alt='' draggable={false}
        style={{ position: 'absolute', left: 0, top: 0, width: 1920 * strip, height: 98, objectFit: 'cover', objectPosition: 'left center' }} />
      <img src={choiceAsset('heidiright.png')} alt='' draggable={false}
        style={{ position: 'absolute', right: 0, bottom: 0, width: 1920 * strip, height: 98, objectFit: 'cover', objectPosition: 'right center' }} />
    </div>
    {ready && <img src={generalAsset('ready.png')} alt='Ready' draggable={false}
      style={{ position: 'absolute', left: (1920 - 470) / 2, top: (1080 - 114) / 2, width: 470, height: 114,
        animation: 'choice-ready-pulse 0.4s ease-in-out infinite' }} />}
    {go && <img src={generalAsset('go.png')} alt='Go' draggable={false}
      style={{ position: 'absolute', left: (1920 - 236) / 2, top: (1080 - 141) / 2, width: 236, height: 141,
        animation: 'choice-go-pulse 0.4s ease-in-out infinite' }} />}
    <div style={{ position: 'absolute', left: 0, right: 0, top: (1080 - 120) / 2, opacity: textOpacity,
      textAlign: 'center', color: '#FEFAE2', transition: 'opacity 200ms ease' }}>
      <div style={{ fontSize: 60, fontWeight: 700 }}>第一题</div>
      <div style={{ fontSize: 24, fontWeight: 700, marginTop: 18 }}>共 {questionCount} 题</div>
    </div>
  </div>
}

/** 官方 `ActivityPlayingComplexBanner` 的反馈序列：结果 → 正确答案/加分数 → 下一题提示。 */
function FeedbackBanner({ definition, resourceMap, session, question, index, total }: {
  definition: ActivityDefinition; resourceMap: Record<string, string>
  session: ReturnType<typeof choiceSession>; question: ActivityQuestion | undefined
  index: number; total: number
}) {
  const elapsed = Math.max(0, CHOICE_FEEDBACK_MS - session.feedbackRemaining)
  const phase = elapsed < 900 ? 0 : elapsed < 1700 ? 1 : 2
  const result = session.result
  const correctIndexes = question ? choiceCorrectIndexes(definition, index) : []
  const nextIndex = index + 1
  const player = session.resultPlayer
  const head = player !== null ? headUrl(definition, resourceMap, player) : undefined
  const totalText = nextIndex === total - 1 && total > 1 ? '最后一题' : `共 ${total} 题`
  return <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
    <div style={{ position: 'absolute', left: 0, top: (1080 - 196) / 2, width: 1920, height: 196 }}>
      <img src={choiceAsset('heidileft.png')} alt='' draggable={false}
        style={{ position: 'absolute', left: 0, top: 0, width: 1920, height: 98, objectFit: 'cover',
          transformOrigin: 'left center', animation: 'choice-strip-in 0.3s ease' }} />
      <img src={choiceAsset('heidiright.png')} alt='' draggable={false}
        style={{ position: 'absolute', right: 0, bottom: 0, width: 1920, height: 98, objectFit: 'cover',
          transformOrigin: 'right center', animation: 'choice-strip-in 0.3s ease' }} />
    </div>
    <div style={{ position: 'absolute', left: 0, right: 0, top: (1080 - 196) / 2, height: 196,
      display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#FEFAE2' }}>
      {phase === 0 && <div style={{ display: 'flex', alignItems: 'center', animation: 'choice-tip-in 0.3s ease' }}>
        {result === 'correct' ? <>
          {question && correctIndexes.map(option => <img key={option} src={choiceAsset(OPTION_IMAGES[option])} alt=''
            draggable={false} style={{ width: 120, height: 120, marginRight: 20 }} />)}
          <span style={{ fontSize: 60, fontWeight: 700, marginLeft: 20 }}>回答正确</span>
        </> : result === 'timeout' ? <>
          <img src={choiceAsset('ic_overtime.png')} alt='' draggable={false}
            style={{ width: 120, height: 120, marginRight: 40 }} />
          <span style={{ fontSize: 48, fontWeight: 700 }}>时间到</span>
        </> : <>
          <img src={choiceAsset('btn_option_error.png')} alt='' draggable={false}
            style={{ width: 120, height: 120, marginRight: 20 }} />
          <span style={{ fontSize: 60, fontWeight: 700, marginLeft: 20 }}>回答错误</span>
        </>}
      </div>}
      {phase === 1 && (result === 'correct' ? <div key={session.feedbackSeq}
        style={{ display: 'flex', alignItems: 'center', animation: 'choice-tip-in 0.3s ease' }}>
        {head && <img src={head} alt='' draggable={false} style={{ width: 116, height: 116, marginRight: 40, objectFit: 'contain' }} />}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
          {session.players[player || 0].combo > 1 && <span style={{ fontSize: 30, fontWeight: 700,
            color: '#FFEB51', textShadow: '0 2px 2px rgba(196,122,51,0.75)' }}>{session.players[player || 0].combo} 连击</span>}
          <span style={{ display: 'flex', alignItems: 'center' }}>
            <img src={choiceAsset('score.png')} alt='' draggable={false}
              style={{ width: 48, height: 51, marginRight: 12, objectFit: 'contain' }} />
            <span style={{ fontSize: 48, fontWeight: 700 }}>+100 分</span>
          </span>
        </div>
      </div> : <div style={{ display: 'flex', alignItems: 'center', animation: 'choice-tip-in 0.3s ease' }}>
        {question && correctIndexes.map(option => <img key={option} src={choiceAsset(OPTION_IMAGES[option])} alt=''
          draggable={false} style={{ width: 120, height: 120, marginRight: 20 }} />)}
        <span style={{ fontSize: 60, fontWeight: 700, marginLeft: 20 }}>正确答案</span>
      </div>)}
      {phase === 2 && nextIndex < total && <div style={{ textAlign: 'center', animation: 'choice-tip-in 0.3s ease' }}>
        <div style={{ fontSize: 60, fontWeight: 700 }}>第{chineseNumber(nextIndex + 1)}题</div>
        <div style={{ fontSize: 24, fontWeight: 700, marginTop: 18 }}>{totalText}</div>
      </div>}
    </div>
  </div>
}

function FinishScreen({ definition, resourceMap, session, onReset, onReview }: {
  definition: ActivityDefinition; resourceMap: Record<string, string>
  session: ReturnType<typeof choiceSession>; onReset: () => void; onReview: () => void
}) {
  const [scores] = useState<[number, number]>([session.players[0].score, session.players[1].score])
  const tie = scores[0] === scores[1]
  const winner: 0 | 1 | null = tie ? null : scores[0] > scores[1] ? 0 : 1
  const order: Array<0 | 1> = winner === null ? [0, 1] : [winner, winner === 0 ? 1 : 0]
  const ending = imageUrl(resourceMap, definition.choiceAssets?.endingBackground)
  return <div style={{ position: 'absolute', inset: 0 }}>
    {ending && <img src={ending} alt='' draggable={false}
      style={{ position: 'absolute', inset: 0, width: 1920, height: 1080, objectFit: 'cover' }} />}
    <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.4)' }} />
    <div style={{ position: 'absolute', left: (1920 - 1464) / 2, top: 0, display: 'flex' }}>
      {order.map((side, position) => {
        const soleWinner = !tie && position === 0
        const head = headUrl(definition, resourceMap, side)
        const tip = tie ? '平局' : soleWinner ? '获胜' : '惜败'
        const stats = session.players[side]
        return <div key={side} style={{ position: 'relative', width: 552, height: 816, margin: '0 90px',
          animation: 'choice-rank-in 0.45s ease' }}>
          {soleWinner && <img src={generalAsset('winspecialeffects.png')} alt='' draggable={false}
            style={{ position: 'absolute', left: (552 - 421) / 2, top: 0, width: 421, height: 421,
              animation: 'choice-spin 3s linear infinite' }} />}
          <img src={generalAsset('rankitembackground.png')} alt='' draggable={false}
            style={{ position: 'absolute', left: 0, top: 214, width: 552, height: 602 }} />
          {tie ? <img src={generalAsset('tiehead.png')} alt='' draggable={false}
            style={{ position: 'absolute', left: (552 - 372) / 2, top: 78, width: 372, height: 186 }} />
            : soleWinner ? <img src={generalAsset('winhead.png')} alt='' draggable={false}
              style={{ position: 'absolute', left: (552 - 372) / 2, top: 66, width: 372, height: 198 }} /> : null}
          {head && <img src={head} alt='' draggable={false}
            style={{ position: 'absolute', left: (552 - 152) / 2, top: 264 + 6, width: 152, height: 152, objectFit: 'contain' }} />}
          <div style={{ position: 'absolute', left: 0, top: 428, width: 552, height: 60,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 40, fontWeight: 700, color: JUDGE_TEXT }}>
            <span>{stats.score}</span><span style={{ marginLeft: 5 }}>分</span>
          </div>
          <div style={{ position: 'absolute', left: 0, top: 488, width: 552, height: 88,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 40, fontWeight: 700, color: JUDGE_TEXT, opacity: 0.7 }}>{tip}</div>
          <div style={{ position: 'absolute', left: (552 - 490) / 2, top: 584, width: 490, height: 190,
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
            fontSize: 48, color: JUDGE_TEXT, lineHeight: 1.15 }}>
            <div style={{ margin: '8px 0' }}>答对 {stats.right} 题</div>
            <div style={{ margin: '8px 0' }}>答错 {stats.wrong} 题</div>
          </div>
        </div>
      })}
    </div>
    <div style={{ position: 'absolute', left: 0, right: 0, top: 860, display: 'flex', justifyContent: 'center',
      opacity: 0, animation: 'choice-buttons-in 0.6s ease 0.45s forwards' }}>
      <button type='button' aria-label='查看答案' onClick={onReview}
        style={{ width: 130, height: 130, margin: '0 45px', padding: 0, border: 'none', background: 'transparent', cursor: 'pointer' }}>
        <img src={generalAsset('result.png')} alt='' draggable={false} style={{ width: 130, height: 130, objectFit: 'contain' }} />
      </button>
      <button type='button' aria-label='重新开始' onClick={onReset}
        style={{ width: 130, height: 130, margin: '0 45px', padding: 0, border: 'none', background: 'transparent', cursor: 'pointer' }}>
        <img src={generalAsset('reset.png')} alt='' draggable={false} style={{ width: 130, height: 130, objectFit: 'contain' }} />
      </button>
    </div>
  </div>
}

/** 官方结束页“查看答案”列表与单题详情。 */
function ReviewScreen({ definition, resourceMap, session, onBack, onReset }: {
  definition: ActivityDefinition; resourceMap: Record<string, string>
  session: ReturnType<typeof choiceSession>; onBack: () => void; onReset: () => void
}) {
  const [detail, setDetail] = useState<number | null>(null)
  const questions = definition.questions || []
  const ending = imageUrl(resourceMap, definition.choiceAssets?.endingBackground)
  const panelLeft = (1920 - 1338) / 2 + 95
  return <div style={{ position: 'absolute', inset: 0 }}>
    {ending && <img src={ending} alt='' draggable={false}
      style={{ position: 'absolute', inset: 0, width: 1920, height: 1080, objectFit: 'cover' }} />}
    <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.4)' }} />
    <div style={{ position: 'absolute', left: panelLeft, top: (1080 - 971) / 2, width: 1338, height: 971 }}>
      <img src={choiceAsset(detail === null ? 'bg_window_answer.png' : 'bg_window_answer_details.png')} alt='' draggable={false}
        style={{ position: 'absolute', inset: 0, width: 1338, height: 971 }} />
      {detail === null ? <>
        <div style={{ position: 'absolute', left: 0, top: 0, width: 1338, height: 110, display: 'flex',
          alignItems: 'center', justifyContent: 'center', fontSize: 64, fontWeight: 700, color: JUDGE_TEXT }}>查看答案</div>
        <div style={{ position: 'absolute', left: 96, top: 138, fontSize: 48, fontWeight: 700,
          color: JUDGE_TEXT, opacity: 0.7 }}>题目</div>
        <div style={{ position: 'absolute', left: 60, top: 218, width: 1030, height: 672, overflowY: 'auto' }}>
          {questions.map((question, index) => <button key={question.id} type='button' onClick={() => setDetail(index)}
            style={{ display: 'flex', alignItems: 'center', width: '100%', minHeight: 98, margin: '0 0 8px',
              padding: '0 40px', border: 'none', background: 'rgba(255,255,255,0.35)', borderRadius: 6,
              cursor: 'pointer', textAlign: 'left', fontFamily: FONT }}>
            <span style={{ fontSize: 40, color: BROWN, width: 50 }}>{index + 1}</span>
            <span style={{ flex: 1, fontSize: 40, color: BROWN, overflow: 'hidden', whiteSpace: 'nowrap',
              textOverflow: 'ellipsis' }}>{question.text}</span>
            <span style={{ fontSize: 40, color: JUDGE_TEXT, opacity: 0.5, marginLeft: 20 }}>查看详情</span>
          </button>)}
        </div>
      </> : <>
        <div style={{ position: 'absolute', left: 0, top: 0, width: 1338, height: 110, display: 'flex',
          alignItems: 'center', justifyContent: 'center', fontSize: 64, fontWeight: 700, color: BROWN }}>第 {detail + 1} 题</div>
        <button type='button' onClick={() => setDetail(null)}
          style={{ position: 'absolute', left: 48, top: 142, display: 'flex', alignItems: 'center', gap: 8,
            border: 'none', background: 'transparent', cursor: 'pointer', fontFamily: FONT,
            fontSize: 48, fontWeight: 700, color: BROWN, opacity: 0.7 }}>
          <img src={choiceAsset('ic_back.png')} alt='' draggable={false} style={{ width: 40, height: 40 }} /> 返回
        </button>
        <div style={{ position: 'absolute', left: 100, top: 228, width: 700, maxHeight: 148,
          fontSize: 36, fontWeight: 700, color: BROWN, lineHeight: 1.2, whiteSpace: 'pre-wrap' }}>
          {questions[detail].text}
        </div>
        <div style={{ position: 'absolute', left: 100, top: 392, width: 760 }}>
          {questions[detail].options.map((option, optionIndex) => <div key={option.id} style={{ display: 'flex',
            alignItems: 'center', marginBottom: 10, fontSize: 36, color: BROWN }}>
            <img src={choiceAsset(option.correct ? 'ic_answer_correct.png' : 'ic_answer_error.png')} alt=''
              draggable={false} style={{ width: 36, height: 32, marginRight: 26 }} />
            <span style={{ width: 36 }}>{OPTION_LETTERS[optionIndex]}</span>
            <span>{option.text}</span>
          </div>)}
        </div>
        <div style={{ position: 'absolute', left: 100, top: 760, display: 'flex', alignItems: 'center', gap: 30,
          fontSize: 36, fontWeight: 700, color: BROWN }}>
          <span>玩家作答</span>
          {[0, 1].map(side => <span key={side} style={{ display: 'flex', alignItems: 'center' }}>
            {headSmallUrl(definition, resourceMap, side as 0 | 1) && <img src={headSmallUrl(definition, resourceMap, side as 0 | 1)} alt=''
              draggable={false} style={{ width: 64, height: 64, objectFit: 'contain', marginRight: 8 }} />}
            <span>{session.players[side].right} / {questions.length}</span>
          </span>)}
        </div>
      </>}
      <div style={{ position: 'absolute', left: 1100, top: 0, width: 160, height: 971,
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        <button type='button' aria-label='返回排名' onClick={detail === null ? onBack : () => setDetail(null)}
          style={{ width: 120, height: 120, margin: '20px 0', padding: 0, border: 'none',
            background: 'transparent', cursor: 'pointer' }}>
          <img src={generalAsset('buttonback_normal.png')} alt='' draggable={false}
            style={{ width: 120, height: 120, objectFit: 'contain' }} />
        </button>
        <button type='button' aria-label='重新开始' onClick={onReset}
          style={{ width: 120, height: 120, margin: '20px 0', padding: 0, border: 'none',
            background: 'transparent', cursor: 'pointer' }}>
          <img src={generalAsset('reset.png')} alt='' draggable={false}
            style={{ width: 120, height: 120, objectFit: 'contain' }} />
        </button>
      </div>
    </div>
  </div>
}

export function ChoiceActivity({ definition, active, width, height, resourceMap }: {
  definition: ActivityDefinition; active: boolean; width: number; height: number
  resourceMap: Record<string, string>
}) {
  const [, refresh] = useReducer(value => value + 1, 0)
  const session = choiceSession(definition)
  const questions = definition.questions || []
  const scale = width / 1920
  const stageHeight = scale > 0 ? height / scale : 1080
  const multi = choiceIsMulti(definition)
  const question = questions[session.index]
  const state = session.state
  const maxScore = questions.length * 100
  const scores: [number, number] = [session.players[0].score, session.players[1].score]
  const correctIndexes = choiceCorrectIndexes(definition)

  // 切出放映或窗口失焦时暂停，和官方 ActivityPauseControl 一致。
  useEffect(() => {
    const pause = () => {
      const current = choiceSession(definition)
      if (current.state === 'running' || current.state === 'countdown') {
        pauseChoice(definition)
        refresh()
      }
    }
    if (!active) pause()
    window.addEventListener('blur', pause)
    document.addEventListener('visibilitychange', pause)
    return () => {
      pause()
      window.removeEventListener('blur', pause)
      document.removeEventListener('visibilitychange', pause)
    }
  }, [definition, active])

  // Ready-Go 播放 ReadyGo；1.8 秒后循环 BGM（官方 BeginReadyGoAnimation）。
  useEffect(() => {
    if (!active) return
    if (state === 'countdown') {
      playActivityAudio(definition, 'ReadyGo')
      const timer = window.setTimeout(() => {
        const current = choiceSession(definition)
        if (current.state === 'countdown' || current.state === 'running') {
          startActivityMusic(definition, 'BackgroundMusic', 0.35)
        }
      }, 1800)
      return () => window.clearTimeout(timer)
    }
    if (state === 'start' || state === 'finished') stopActivityMusic()
  }, [definition, active, state])

  useEffect(() => () => stopActivityMusic(), [definition])

  // 50ms 节拍推进 Ready-Go、答题倒计时与反馈横幅。
  useEffect(() => {
    if (!active || (state !== 'countdown' && state !== 'running')) return
    let last = performance.now()
    const timer = window.setInterval(() => {
      const now = performance.now()
      const elapsed = now - last
      last = now
      const current = choiceSession(definition)
      const events = advanceChoice(definition, elapsed)
      if (events.countdown) playActivityAudio(definition, 'QuestionCountingDown')
      if (events.timeout) playActivityAudio(definition, 'QuestionCountDownEnd')
      if (events.finished) {
        stopActivityMusic()
        playActivityAudio(definition, 'FinishCheer')
        playActivityAudio(definition, 'ActivityFinish')
      }
      if (events.countdown || events.timeout || events.finished || current.state === 'running'
        || current.state === 'countdown' || current.state === 'finished') refresh()
    }, 50)
    return () => window.clearInterval(timer)
  }, [definition, active, state])

  if (!active) return null

  const handleStart = () => {
    playActivityAudio(definition, 'Button')
    prepareChoice(definition)
    refresh()
  }
  const handleReset = () => {
    playActivityAudio(definition, 'Reset')
    restartChoice(definition)
    stopActivityMusic()
    refresh()
  }
  const handleResume = () => {
    resumeChoice(definition)
    refresh()
  }
  const handlePause = () => {
    if (state === 'running' || state === 'countdown') {
      pauseChoice(definition)
      refresh()
    }
  }
  const handleOption = (player: 0 | 1, option: number) => {
    if (state !== 'running' || session.result) return
    const current = session.players[player]
    if (current.committed) return
    selectChoiceOption(definition, player, option)
    if (multi) playActivityAudio(definition, 'AnswerButtonClick')
    else if (current.correct === true) playActivityAudio(definition, 'AnswerButtonClick')
    else if (current.correct === false) playActivityAudio(definition, 'ClickWrong')
    refresh()
  }
  const handleSubmit = (player: 0 | 1) => {
    if (state !== 'running' || session.result) return
    const current = session.players[player]
    if (current.committed) return
    commitChoice(definition, player)
    if (current.correct === true) playActivityAudio(definition, 'AnswerButtonClick')
    else playActivityAudio(definition, 'ClickWrong')
    refresh()
  }
  const handleReview = () => {
    toggleChoiceReview(definition)
    refresh()
  }

  const plus: 0 | 1 | null = state === 'running' && session.result === 'correct' && session.feedbackRemaining > CHOICE_FEEDBACK_MS - 700
    ? session.resultPlayer : null

  return <section aria-label='答题比赛' data-activity-canvas='Choice' data-activity-control='true' data-prevent-swipe='true'
    style={overlayStyle} onClick={event => event.stopPropagation()} onPointerDown={event => event.stopPropagation()}>
    <style>{`
      @keyframes choice-score-pop { 0% { transform: scale(1); } 50% { transform: scale(1.2); } 100% { transform: scale(1); } }
      @keyframes choice-timer-pulse { 0%,100% { transform: scale(1); } 50% { transform: scale(1.2); } }
      @keyframes choice-plus { 0% { opacity: 1; transform: translateY(0); } 100% { opacity: 0; transform: translateY(-15px); } }
      @keyframes choice-start-pop { 0% { transform: scale(0.9); } 33% { transform: scale(1); } 66% { transform: scale(0.9); } 100% { transform: scale(1); } }
      @keyframes choice-strip-in { from { transform: scaleX(0); } to { transform: scaleX(1); } }
      @keyframes choice-tip-in { from { opacity: 0; transform: translateY(40px); } to { opacity: 1; transform: translateY(0); } }
      @keyframes choice-ready-pulse { 0%,100% { transform: scale(1); } 50% { transform: scale(1.11); } }
      @keyframes choice-go-pulse { 0%,100% { transform: scale(1); } 50% { transform: scale(1.11); } }
      @keyframes choice-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
      @keyframes choice-rank-in { from { opacity: 0; transform: translateY(-900px); } 83% { opacity: 1; transform: translateY(20px); } to { opacity: 1; transform: translateY(0); } }
      @keyframes choice-buttons-in { to { opacity: 1; } }
    `}</style>
    <div style={{ position: 'absolute', left: 0, top: 0, width: 1920, height: stageHeight,
      transform: `scale(${scale})`, transformOrigin: 'top left' }}>
      {state !== 'finished' && <ChoiceHeader definition={definition} resourceMap={resourceMap}
        scores={scores} maxScore={maxScore} plus={plus} />}
      {state === 'start' && <StartScreen definition={definition} onStart={handleStart} />}
      {state === 'countdown' && <ReadyGo elapsed={session.countdownElapsed} questionCount={questions.length} />}
      {(state === 'running' || state === 'paused') && question && <>
        <QuestionStage question={question} index={session.index} multi={multi}
          remaining={session.remaining} players={session.players}
          result={session.result} correctIndexes={correctIndexes} state={state}
          onPause={handlePause} onOption={handleOption} onSubmit={handleSubmit} />
        {state === 'running' && session.result && <FeedbackBanner definition={definition} resourceMap={resourceMap}
          session={session} question={question} index={session.index} total={questions.length} />}
      </>}
      {state === 'paused' && <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.45)',
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 30 }}>
        <div style={{ width: 520, padding: '36px 60px', borderRadius: 26, background: '#F7E4B8',
          border: '6px solid #DEAE55', textAlign: 'center', boxShadow: '0 8px 20px rgba(0,0,0,0.25)' }}>
          <div style={{ fontSize: 48, fontWeight: 700, color: BROWN, marginBottom: 26 }}>活动已暂停</div>
          <div style={{ display: 'flex', gap: 24, justifyContent: 'center' }}>
            <button type='button' onClick={handleResume}
              style={{ padding: '14px 40px', border: '3px solid #DEAE55', borderRadius: 14, background: '#F0D58A',
                color: BROWN, fontSize: 32, fontWeight: 700, cursor: 'pointer', fontFamily: FONT }}>继续</button>
            <button type='button' onClick={handleReset}
              style={{ padding: '14px 40px', border: '3px solid #DEAE55', borderRadius: 14, background: '#F0D58A',
                color: BROWN, fontSize: 32, fontWeight: 700, cursor: 'pointer', fontFamily: FONT }}>重新开始</button>
          </div>
        </div>
      </div>}
      {state === 'finished' && (session.reviewing
        ? <ReviewScreen definition={definition} resourceMap={resourceMap} session={session}
          onBack={() => { toggleChoiceReview(definition); refresh() }} onReset={handleReset} />
        : <FinishScreen definition={definition} resourceMap={resourceMap} session={session}
          onReset={handleReset} onReview={handleReview} />)}
    </div>
  </section>
}

import type { ActivityDefinition } from '../../types'

/**
 * 官方安装目录 `Activities/Audios/ActivityAudios.config` 的事件映射。
 * 这里只内置随课播放器需要的事件；文件名保留官方相对路径。
 */
export type ActivityAudioEvent = 'Reset' | 'DragIn' | 'DragLeave' | 'AllTrue' | 'Button' | 'ReadyGo'
  | 'CheckAnswer' | 'CheckAnswer_True' | 'CheckAnswer_Wrong' | 'ClickCorrect' | 'ClickWrong'
  | 'AnswerButtonClick' | 'ScorePlus' | 'FinishCheer' | 'ActivityFinish'
  | 'QuestionCountingDown' | 'QuestionCountDownEnd' | 'BackgroundMusic' | 'AuditoriumBackground'
  | 'TimerEnding' | 'Victory' | 'GameBack'
  | 'Fireworks' | 'MagicQuestionShow' | 'PlayerSpeedLine' | 'Amazing' | 'WinnerAttack' | 'LoserComeBack'
  | 'LightingAttack' | 'LightingHit' | 'FrozenAttack' | 'FrozenHit' | 'HammerAttack' | 'HammerHit'
  | 'ComeOnFight'

const sounds: Record<string, Partial<Record<ActivityAudioEvent, string>>> = {
  Classify: {
    Reset: 'click.mp3', DragIn: 'get_in.mp3', DragLeave: 'moveback.wav',
    AllTrue: 'victory.mp3', Button: 'Button.mp3', ReadyGo: 'ReadyGo.mp3'
  },
  SuperClassify: {
    Reset: 'click.mp3', DragIn: 'get_in.mp3', DragLeave: 'moveback.wav', AllTrue: 'victory.mp3'
  },
  GroupCompetition: {
    Reset: 'click.mp3', CheckAnswer_True: 'Correct.mp3', CheckAnswer_Wrong: 'Error.mp3',
    Victory: 'Statistical.mp3', Button: 'Button.mp3', ReadyGo: 'ReadyGo.mp3', GameBack: 'GameBack.mp3'
  },
  GapFilling: {
    Reset: 'click.mp3', DragIn: 'get_in.mp3', CheckAnswer_True: 'right.mp3',
    CheckAnswer_Wrong: 'wrong2.mp3', AllTrue: 'victory.mp3'
  },
  TextMatch: {
    Reset: 'click.mp3', DragIn: 'get_in.mp3', CheckAnswer: 'click.mp3',
    CheckAnswer_Wrong: 'moveback.wav', AllTrue: 'victory.mp3'
  },
  Choice: {
    Reset: 'click.mp3', DragIn: 'get_in.mp3', DragLeave: 'moveback.wav', AllTrue: 'victory.mp3',
    Button: 'Button.mp3', ReadyGo: 'ReadyGo.mp3', ActivityFinish: 'Judge/ActivityFinish.mp3',
    // 官方 ChoiceActivityAudioKeys.AnswerButtonClick 实际映射到事件 DragIn；
    // AuditoriumBackground 实际映射到 FinishCheer。
    AnswerButtonClick: 'get_in.mp3', QuestionCountingDown: 'Judge/QuestionCountingDown.mp3',
    QuestionCountDownEnd: 'Judge/QuestionCountDownEnd.mp3', AuditoriumBackground: 'Choice/finish_cheer.mp3',
    BackgroundMusic: 'Choice/bgm.mp3', ClickWrong: 'Choice/click_wrong.mp3',
    ClickCorrect: 'Choice/click_correct.mp3', FinishCheer: 'Choice/finish_cheer.mp3',
    ScorePlus: 'right.mp3', TimerEnding: 'TimerEnding.mp3'
  },
  Judge: {
    BackgroundMusic: 'Judge/BackgroundMusic.mp3', ReadyGo: 'Judge/ReadyGo.mp3',
    AuditoriumBackground: 'Judge/AuditoriumBackground.mp3', ActivityFinish: 'Judge/ActivityFinish.mp3',
    AnswerButtonClick: 'Judge/AnswerButtonClick.mp3', QuestionCountingDown: 'Judge/QuestionCountingDown.mp3',
    QuestionCountDownEnd: 'Judge/QuestionCountDownEnd.mp3', Fireworks: 'Judge/Fireworks.mp3',
    MagicQuestionShow: 'Judge/MagicQuestionShow.mp3', PlayerSpeedLine: 'Judge/PlayerSpeedLine.mp3',
    Amazing: 'Judge/Amazing.mp3', WinnerAttack: 'Judge/WinnerAttack.mp3',
    LoserComeBack: 'Judge/LoserComeBack.mp3', LightingAttack: 'Judge/LightingAttack.mp3',
    LightingHit: 'Judge/LightingHit.mp3', FrozenAttack: 'Judge/FrozenAttack.mp3',
    FrozenHit: 'Judge/FrozenHit.mp3', HammerAttack: 'Judge/HammerAttack.mp3',
    HammerHit: 'Judge/HammerHit.mp3', ComeOnFight: 'Judge/ComeOnFight.mp3'
  }
}

const cache = new Map<string, HTMLAudioElement>()

export function activityAudioUrl(file: string) {
  const base = (import.meta.env?.BASE_URL || '/').replace(/\/?$/, '/')
  return `${base}activity-audio/${file}`
}

function audioFor(file: string) {
  if (typeof Audio === 'undefined') return null
  let audio = cache.get(file)
  if (!audio) {
    try {
      audio = new Audio(activityAudioUrl(file))
      audio.preload = 'auto'
      cache.set(file, audio)
    } catch {
      return null
    }
  }
  return audio
}

/** 保存定义里的 `IsPlayAudio` 是官方开关；关闭时不播放任何活动音效。 */
export function playActivityAudio(
  definition: Pick<ActivityDefinition, 'key' | 'isPlayAudio'>,
  event: ActivityAudioEvent
) {
  if (!definition.isPlayAudio) return
  const file = sounds[definition.key]?.[event]
  if (!file) return
  const audio = audioFor(file)
  if (!audio) return
  try {
    audio.pause()
    audio.currentTime = 0
    void audio.play().catch(() => {})
  } catch {
    // 自动播放策略或浏览器不支持音频时静默降级。
  }
}

/** 背景音乐/循环音效需要显式停止；同一时间只保留一条活动 BGM。 */
let music: HTMLAudioElement | null = null
export function startActivityMusic(
  definition: Pick<ActivityDefinition, 'key' | 'isPlayAudio'>,
  event: ActivityAudioEvent,
  volume = 0.4
) {
  if (!definition.isPlayAudio) return
  const file = sounds[definition.key]?.[event]
  if (!file) return
  const audio = audioFor(file)
  if (!audio) return
  stopActivityMusic()
  try {
    audio.loop = true
    audio.volume = volume
    audio.currentTime = 0
    void audio.play().catch(() => {})
    music = audio
  } catch {
    music = null
  }
}

export function stopActivityMusic() {
  if (!music) return
  try {
    music.pause()
    music.loop = false
    music.currentTime = 0
  } catch {
    // 忽略卸载过程中的媒体异常。
  }
  music = null
}

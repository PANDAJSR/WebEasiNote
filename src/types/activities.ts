import type { Brush } from '../enbx/brushes'
import type { SlideElement } from './slide'
import type { TextElement } from './text'
import type { MatchingConfig } from '../enbx/activities/matching-config'
import type { ActivityQuestion, ChoiceConfig, JudgeConfig } from '../enbx/activities/question-config'
import type { CompetitionConfig } from '../enbx/activities/competition-config'

export interface ActivityElement {
  type: 'activity'
  id: string
  rawXml?: string
  x: number
  y: number
  width: number
  height: number
  rotation: number
  activityId: string
  resourceId: string
  role: 'background' | 'container' | 'material' | 'unknown'
  background?: Brush
  stroke?: Brush
  strokeThickness: number
  roundRadius: number
  text?: TextElement
  contents: SlideElement[]
}

export interface ActivityCategory {
  id: string
  name: string
  items: { id: string; name: string }[]
}

/** Choice 官方 `ChoiceResourcesExtension`：头像与开始/结束背景都引用课件资源。 */
export interface ChoiceAssets {
  leftHeadLarge?: string
  leftHeadSmall?: string
  rightHeadLarge?: string
  rightHeadSmall?: string
  background?: string
  endingBackground?: string
}

/** Judge 官方 `JudgeRoleSaveInfo`：角色头像、跑动/胜利/失败/攻击/受击帧。 */
export interface JudgeRoleAssets {
  name?: string
  /** 活动素材原图（大图，编辑态预览与开始页使用）。 */
  portrait?: string
  /** 结算与头像 152×152。 */
  head?: string
  run: string[]
  win: string[]
  lost: string[]
  attack: string[]
  /** `BeAttackedResources`：冻结 / 雷击 / 压扁。 */
  freeze?: string
  thunder: string[]
  press?: string
}

/** Judge 官方 `JudgeResourcesExtension` 与 `Resources` 中的背景、赛道、面板与角色。 */
export interface JudgeAssets {
  background?: string
  /** `RunWayResources`：起点 / 普通 / 终点三张 920×360 跑道。 */
  runway: string[]
  /** `TopicBoardResources`：答题面板上 / 中 / 下背景。 */
  topicBoards: string[]
  roles: JudgeRoleAssets[]
}

/** 保存定义保持只读；答题位置和已完成素材由放映会话单独管理。 */
export interface ActivityDefinition {
  id: string
  key: string
  isPlayAudio: boolean
  mode: string
  categories: ActivityCategory[]
  matching?: MatchingConfig
  questions?: ActivityQuestion[]
  judge?: JudgeConfig
  choice?: ChoiceConfig
  choiceAssets?: ChoiceAssets
  judgeAssets?: JudgeAssets
  competition?: CompetitionConfig
  hotspotOffsets?: Record<string, number>
  playable: boolean
  diagnostics: string[]
  rawXml: string
}

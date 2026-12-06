import type { ActivityCategory, ActivityDefinition, SlideElement, SlideIssue } from '../../types'
import { getDirectChildElement as child, getDirectChildText as text } from '../xml-utils'
import { parseClassificationConfig, validateActivityMembers } from './classification-config'
import { parseMatchingConfig } from './matching-config'
import { parseQuestionConfig } from './question-config'
import { parseCompetitionConfig } from './competition-config'

export function parseActivities(slide: Element, elements: SlideElement[], slideId: string, issues: SlideIssue[]): ActivityDefinition[] {
  const extensions = child(slide, 'Extensions')
  const nodes = [...Array.from(extensions?.children || []), ...Array.from(slide.children)]
    .filter(node => node.tagName === 'Activity')
  const definitions = nodes.map(node => {
    const diagnostics: string[] = []
    const id = text(node, 'Id') || ''
    const key = text(node, 'Key') || ''
    const config = child(node, 'Config')
    const setting = child(node, 'ActivitySetting') || node
    const hotspotOffsets: Record<string, number> = {}
    const resources = child(setting, 'Resources')
    for (const resource of Array.from(resources?.children || [])) {
      const type = text(resource, 'Type')
      const offset = text(child(resource, 'HotspotInfo') || resource, 'RelativeOffset')
      if (type && offset?.trim() && Number.isFinite(Number(offset))) hotspotOffsets[type] = Number(offset)
    }
    let categories: ActivityCategory[] = []
    let matching: ActivityDefinition['matching']
    let questions: ActivityDefinition['questions']
    let judge: ActivityDefinition['judge']
    let choice: ActivityDefinition['choice']
    let choiceAssets: ActivityDefinition['choiceAssets']
    let judgeAssets: ActivityDefinition['judgeAssets']
    let competition: ActivityDefinition['competition']
    let mode = 'Classical'
    try {
      if (!config) throw new Error('缺少 Config')
      if (key === 'Classify' || key === 'SuperClassify') {
        ;({ categories, mode } = parseClassificationConfig(config))
        // 官方只有 Classify 在 Fighting 模式下创建 ClassifyGameController；超级分类没有对抗玩法。
        if (mode === 'Fighting' && key !== 'Classify') diagnostics.push('超级分类不支持对抗模式')
        else if (mode !== 'Classical' && mode !== 'Fighting') diagnostics.push('无法识别的分类模式')
        diagnostics.push(...validateActivityMembers(id, categories, elements))
      } else if (key === 'TextMatch' || key === 'GapFilling') {
        const parsed = parseMatchingConfig(key, config)
        categories = parsed.categories
        matching = parsed.matching
        diagnostics.push(...parsed.diagnostics)
        for (const link of parsed.linkedElements) {
          const matches = elements.filter(element => element.id === link.id)
          if (matches.length !== 1 || matches[0].type !== 'activity' || matches[0].role !== link.role
            || matches[0].activityId !== id) diagnostics.push(`无法关联 ${link.role}: ${link.id}`)
          else if (matches[0].groupId) diagnostics.push(`组合内活动成员暂不支持答题: ${link.id}`)
        }
      } else if (key === 'GroupCompetition') {
        const parsed = parseCompetitionConfig(config)
        competition = parsed.competition
        diagnostics.push(...parsed.diagnostics)
        for (const item of competition?.items || []) {
          const matches = elements.filter(element => element.id === item.id)
          if (matches.length !== 1 || matches[0].type !== 'activity' || matches[0].activityId !== id || matches[0].groupId) {
            diagnostics.push(`无法关联竞争素材: ${item.id}`)
          }
        }
      } else if (key === 'Choice' || key === 'Judge') {
        const parsed = parseQuestionConfig(key, config)
        questions = parsed.questions
        judge = parsed.judge
        choice = parsed.choice
        diagnostics.push(...parsed.diagnostics)
        if (key === 'Choice') choiceAssets = parseChoiceAssets(setting)
        if (key === 'Judge') judgeAssets = parseJudgeAssets(setting, elements)
      } else diagnostics.push(`玩法 ${key || '未知'} 暂仅静态展示`)
    } catch {
      diagnostics.push('活动配置缺失或格式尚未支持')
    }
    if (!id || nodes.some(other => other !== node && text(other, 'Id') === id)) diagnostics.push('活动 ID 缺失或重复')
    return { id, key, mode, categories, matching, questions, judge, choice, choiceAssets, judgeAssets, competition, hotspotOffsets, diagnostics, playable: !diagnostics.length,
      isPlayAudio: text(node, 'IsPlayAudio')?.toLowerCase() === 'true', rawXml: new XMLSerializer().serializeToString(node) }
  })
  for (const definition of definitions) {
    for (const diagnostic of definition.diagnostics) issues.push({ kind: 'unknown-parameter', slideId,
      elementType: 'Activity', elementId: definition.id, name: '活动兼容性', value: diagnostic })
  }
  for (const element of elements) {
    if (element.type === 'activity' && !definitions.some(definition => definition.id === element.activityId)) {
      issues.push({ kind: 'unknown-parameter', slideId, elementType: 'ActivityItem', elementId: element.id,
        name: 'ActivityId', value: '没有匹配的活动定义，仅静态展示' })
    }
  }
  return definitions
}

function resourceSource(node: Element | null | undefined) {
  const source = node ? text(node, 'Source')?.trim() : ''
  return source?.startsWith('id://') ? source.slice('id://'.length) : undefined
}

function resourceSources(list: Element | null | undefined) {
  return Array.from(list?.children || []).map(resourceSource).filter((source): source is string => !!source)
}

function elementText(element: SlideElement | undefined) {
  if (!element || element.type !== 'activity' || !element.text) return undefined
  const value = element.text.textLines.flatMap(line => line.textRuns.map(run => run.text)).join('')
  return value.trim() || undefined
}

function attackedSources(role: Element) {
  const result = { freeze: [] as string[], thunder: [] as string[], press: [] as string[] }
  for (const node of Array.from(child(role, 'BeAttackedResources')?.children || [])) {
    const source = resourceSource(node)
    if (!source) continue
    const type = text(node, 'Type')
    if (type === 'Freeze') result.freeze.push(source)
    else if (type === 'Thunder') result.thunder.push(source)
    else if (type === 'Press') result.press.push(source)
  }
  return result
}

/** `JudgeResourcesExtension` + `Resources`：官方 HUD 的跑道、答题面板与角色素材。 */
function parseJudgeAssets(setting: Element, elements: SlideElement[]): ActivityDefinition['judgeAssets'] {
  const resources = child(setting, 'Resources')
  let background: string | undefined
  const roles: NonNullable<ActivityDefinition['judgeAssets']>['roles'] = []
  for (const resource of Array.from(resources?.children || [])) {
    const type = text(resource, 'Type')
    if (type === 'Background') {
      background = resourceSource(resource)
      continue
    }
    if (type !== 'Material') continue
    const role = child(resource, 'JudgeRole')
    if (!role) continue
    const id = text(resource, 'Id')
    const element = elements.find(item => item.type === 'activity' && item.resourceId === id)
    const attacked = attackedSources(role)
    roles.push({
      name: elementText(element) || text(role, 'Name') || undefined,
      portrait: resourceSource(resource),
      head: resourceSource(child(role, 'HeadImage')),
      run: resourceSources(child(role, 'RunResources')),
      win: resourceSources(child(role, 'WinResources')),
      lost: resourceSources(child(role, 'LostResources')),
      attack: resourceSources(child(role, 'AttackResources')),
      freeze: attacked.freeze[0],
      thunder: attacked.thunder,
      press: attacked.press[0]
    })
  }
  const extension = child(setting, 'JudgeResourcesExtension')
  const runway = extension ? resourceSources(child(extension, 'RunWayResources')) : []
  const topicBoards = extension ? resourceSources(child(extension, 'TopicBoardResources')) : []
  if (!background && !roles.length && !runway.length && !topicBoards.length) return undefined
  return { background, runway, topicBoards, roles }
}

/** `ChoiceResourcesExtension` 的头像与开始/结束背景由播放控件按索引引用。 */
function parseChoiceAssets(setting: Element): ActivityDefinition['choiceAssets'] {
  const extension = child(setting, 'ChoiceResourcesExtension')
  if (!extension) return undefined
  const backgrounds = resourceSources(child(extension, 'BackgroundResources'))
  const left = resourceSources(child(extension, 'Play1Resources'))
  const right = resourceSources(child(extension, 'Play2Resources'))
  const assets: NonNullable<ActivityDefinition['choiceAssets']> = {
    leftHeadLarge: left[0],
    leftHeadSmall: left[1],
    rightHeadLarge: right[0],
    rightHeadSmall: right[1],
    background: backgrounds[0],
    endingBackground: backgrounds[1]
  }
  return Object.values(assets).some(Boolean) ? assets : undefined
}

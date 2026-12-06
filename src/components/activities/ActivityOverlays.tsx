import type { SlideData } from '../../types'
import type { useActivityPlayback } from '../../viewer/activities/useActivityPlayback'
import { MatchingActivity } from './MatchingActivity'
import { QuestionActivity } from './QuestionActivity'
import { JudgeActivity } from './JudgeActivity'
import { CompetitionActivity } from './CompetitionActivity'
import { ChoiceActivity } from './ChoiceActivity'
import { ClassifyActivity } from './ClassifyActivity'

export function ActivityOverlays({ slide, resourceMap, scale, playback }: {
  slide: SlideData; resourceMap: Record<string, string>; scale: number
  playback: ReturnType<typeof useActivityPlayback>
}) {
  return <>{slide.activities?.filter(definition => definition.playable).map(definition =>
    definition.key === 'Classify' || definition.key === 'SuperClassify'
      ? <ClassifyActivity key={definition.id} definition={definition} elements={slide.elements}
        resourceMap={resourceMap} width={slide.width} height={slide.height} playback={playback} />
      : definition.matching ? <MatchingActivity key={definition.id} definition={definition}
        elements={slide.elements} resourceMap={resourceMap} active width={slide.width} height={slide.height} scale={scale} />
      : definition.competition ? <CompetitionActivity key={definition.id} definition={definition}
        elements={slide.elements} resourceMap={resourceMap} active width={slide.width} height={slide.height} />
        : definition.key === 'Judge' && definition.questions ? <JudgeActivity key={definition.id} definition={definition}
          active width={slide.width} height={slide.height} resourceMap={resourceMap} />
          : definition.choice && definition.questions ? <ChoiceActivity key={definition.id} definition={definition}
            active width={slide.width} height={slide.height} resourceMap={resourceMap} />
            : definition.questions ? <QuestionActivity key={definition.id} definition={definition} active /> : null)}</>
}

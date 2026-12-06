import type { CSSProperties } from 'react'
import type { useActivityPlayback } from '../../viewer/activities/useActivityPlayback'

const BASE = (import.meta.env?.BASE_URL || '/').replace(/\/?$/, '/')
const generalAsset = (name: string) => `${BASE}activity-ui/general/${name}`

const srOnly: CSSProperties = { position: 'absolute', width: 1, height: 1, overflow: 'hidden',
  clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }

/**
 * 官方 Classical 分类没有开始页/HUD，只在画布右侧垂直居中放一个 `ActivityResetControl`
 * 的 79×82 mini reset；进度与暂停状态仅保留为无障碍文本。
 */
export function ActivityControls({ playback, paused, scale = 1, width = 1920 }: {
  playback: ReturnType<typeof useActivityPlayback>; paused: boolean; scale?: number; width?: number
}) {
  // Fighting 分类由 `ClassifyGameController` 管理 HUD/暂停，官方会隐藏 FixedResetControl。
  const classical = playback.playable.filter(definition =>
    !(definition.key === 'Classify' && definition.mode === 'Fighting'))
  if (!classical.length) return null
  // 官方 1920×1080 设计坐标先按课件宽度换算到幻灯片坐标，再乘渲染缩放。
  const unit = scale * (width || 1920) / 1920
  return <div style={{ position: 'absolute', inset: 0, zIndex: 20, pointerEvents: 'none' }}
    data-activity-control='true' data-prevent-swipe='true' onClick={event => event.stopPropagation()}>
    <div style={{ position: 'absolute', right: 60 * unit, top: '50%', transform: 'translateY(-50%)',
      display: 'flex', flexDirection: 'column', gap: 12 * unit }}>
      {classical.map(definition => <button key={definition.id} type='button'
        aria-label='重新开始' title='重新开始' disabled={paused} onClick={() => playback.reset(definition)}
        style={{ border: 0, padding: 0, background: 'transparent', pointerEvents: 'auto',
          cursor: paused ? 'default' : 'pointer', opacity: paused ? 0.45 : 1, lineHeight: 0 }}>
        <img src={generalAsset('minireset.png')} alt='' draggable={false}
          style={{ width: 79 * unit, height: 82 * unit, display: 'block' }} />
      </button>)}
    </div>
    {classical.map(definition => {
      const progress = playback.progress(definition)
      return <span key={definition.id} role='status' aria-live='polite' style={srOnly}>
        {paused ? '活动已暂停' : progress.total > 0 && progress.accepted >= progress.total
          ? '分类完成！' : `已分类 ${progress.accepted} / ${progress.total}`}
      </span>
    })}
    {playback.feedback && <span role='status' aria-live='polite' style={srOnly}>{playback.feedback}</span>}
  </div>
}

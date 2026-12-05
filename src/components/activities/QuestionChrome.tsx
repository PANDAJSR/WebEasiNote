/**
 * 编辑态/静态预览下课堂活动（选择题、判断题）的主题横幅。
 *
 * 官方预览会保留活动创建时的横幅：顶部梯形羊皮纸标题 + 「每题时间：N 秒」圆角计时条。
 * 这两块由 EasiNote 按活动配置绘制（Theme + Interval），并非课件内资源图片，放映时才换成
 * 交互组件。这里按官方静态几何还原，避免编辑态下整块横幅缺失。
 */

const TITLE_COLOR = '#8C5233'
const BANNER_FILL_TOP = '#F0D58A'
const BANNER_FILL_BOTTOM = '#ECD49A'
const BANNER_BORDER = '#DEAE55'
const PILL_FILL = '#EAD3A3'
const PILL_BORDER = '#DBAA53'

export function QuestionActivityChrome({ title, interval }: { title: string; interval: number }) {
  const seconds = Math.max(0, Math.round(interval / 1000))
  const lines = title.trim() ? title.replace(/\r\n?/g, '\n').split('\n') : []
  return <div aria-hidden='true' style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>
    {lines.length > 0 && <>
      <svg width='492' height='142' viewBox='0 0 492 142' style={{ position: 'absolute', left: 393, top: 0 }}>
        <defs>
          <linearGradient id='question-banner-fill' x1='0' y1='0' x2='0' y2='1'>
            <stop offset='0' stopColor={BANNER_FILL_TOP} />
            <stop offset='1' stopColor={BANNER_FILL_BOTTOM} />
          </linearGradient>
        </defs>
        <path d='M0 0 H492 L471 142 H20 Z' fill='url(#question-banner-fill)'
          stroke={BANNER_BORDER} strokeWidth={5} strokeLinejoin='round' />
        {/* 官方羊皮纸两侧的撕裂缺口 */}
        <path d='M1 44 L12 52 L1 58 M491 62 L477 68 L491 74 M4 112 L18 116 L4 121 M488 100 L474 104 L488 109'
          fill='none' stroke={BANNER_BORDER} strokeWidth={4} strokeLinecap='round' />
      </svg>
      <div style={{
        position: 'absolute', left: 393, top: -1, width: 492, height: 142, display: 'flex',
        flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        fontFamily: '"Microsoft YaHei", "微软雅黑", sans-serif', fontSize: 43, lineHeight: '57px',
        fontWeight: 700, color: TITLE_COLOR, textAlign: 'center', whiteSpace: 'pre'
      }}>
        {lines.map((line, index) => <div key={index}>{line}</div>)}
      </div>
    </>}
    <div style={{
      position: 'absolute', left: 489, top: 189, width: 301, height: 80, boxSizing: 'border-box',
      borderRadius: 40, background: PILL_FILL, border: `3px solid ${PILL_BORDER}`, paddingTop: 2,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontFamily: '"Microsoft YaHei", "微软雅黑", sans-serif', fontSize: 24, fontWeight: 700, color: TITLE_COLOR
    }}>
      每题时间：{seconds} 秒
    </div>
  </div>
}

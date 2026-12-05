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
      <svg width='500' height='144' viewBox='0 0 500 144' style={{ position: 'absolute', left: 389, top: 0, overflow: 'visible' }}>
        <defs>
          <linearGradient id='question-banner-fill' x1='0' y1='0' x2='0' y2='1'>
            <stop offset='0' stopColor={BANNER_FILL_TOP} />
            <stop offset='1' stopColor={BANNER_FILL_BOTTOM} />
          </linearGradient>
        </defs>
        {/* 官方横幅顶边落在画布上方（顶边描边不可见），左右/底边描边完整可见。 */}
        <path d='M0 -3.5 H499.5 L478.5 140.5 H20.5 Z' fill='url(#question-banner-fill)'
          stroke={BANNER_BORDER} strokeWidth={7} strokeLinejoin='round' />
        {/* 官方右侧边框比左侧更宽、略深，像纸张卷边的暗部。 */}
        <path d='M500.5 -3.5 L479.5 140.5' stroke='#DBAB54' strokeWidth={8} fill='none' />
        {/* 官方羊皮纸两侧的撕裂缺口：底边贴在边框上、向内收尖的三角形。 */}
        <path d='M2 29.5 L30 30.5 L3 35.5 Z M14.5 112.5 L30 115.5 L15 118.5 Z
          M495 49.5 L482 52.5 L494 55.5 Z M487.5 107.5 L464 110 L486.5 112.5 Z'
          fill={BANNER_BORDER} />
        {/* 右侧折痕阴影 */}
        <path d='M467.5 1 V130' stroke='#DCC37C' strokeWidth={4.5} fill='none' />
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
      position: 'absolute', left: 489, top: 192, width: 301, height: 74, boxSizing: 'border-box',
      borderRadius: 24, background: PILL_FILL, boxShadow: `0 4px 0 ${PILL_BORDER}`,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontFamily: '"Microsoft YaHei", "微软雅黑", sans-serif', fontSize: 24, fontWeight: 700, color: TITLE_COLOR
    }}>
      每题时间：{seconds} 秒
    </div>
  </div>
}

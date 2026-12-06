import { useLayoutEffect, useRef } from 'react'

/**
 * 官方 `AnswerTip` 的矢量图标：72×72 设计尺寸，绿色对勾 / 红色叉，2px 白描边。
 * 几何路径与颜色取自 11451 的 `AnswerTip.xaml`；控制尺寸由 `AnswerTip.xaml.cs`
 * 按幻灯片缩放比例设置，动画是 `AnswerTipAnimation` 的 scale 2→1、opacity 0→1、0.3s。
 */
const TRUE_PATH = 'M14.8067,38.8245L14.8067,38.8245 11,42.2779 32.5333,63.1426 66.2152,13.791 63.4085,11 31.4672,46.9727z'
const FALSE_PATH = 'M40.7842082,31.7919703L24.7696343,17.1107908 16.186614,24.4742683 36.2196695,38.0751135 23.0444931,56.2109044 23.9407137,60.2731673 41.3655418,41.5687499 64.3054311,57.1431032 64.3030008,53.3525577 46.0102868,36.5829189 64.0954723,17.1696508 53.3696558,14.4679482 40.7842082,31.7919703z'
const FALSE_TRANSFORM = 'matrix(0.970295726275996,-0.241921895599668,0.241921895599668,0.970295726275996,-7.84527734748279,10.8464594585586)'

/** 官方答案提示：在素材右下角内缩 10 设计像素，以 2 倍大小淡入后缩到正常大小。 */
export function MatchingResult({ id, index, x, y, size, correct, delay }: {
  id: string; index: number; x: number; y: number; size: number; correct: boolean; delay: number
}) {
  const node = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const animation = node.current?.animate?.([{ opacity: 0, transform: 'scale(2)' },
      { opacity: 1, transform: 'scale(1)' }], { duration: 300, delay, fill: 'backwards' })
    void animation?.finished?.catch(() => {})
    return () => animation?.cancel()
  }, [correct, delay])
  return <div ref={node} role='status' data-matching-result={id}
    aria-label={`空位 ${index + 1}：${correct ? '正确' : '错误'}`}
    style={{ position: 'absolute', left: x, top: y, width: size, height: size,
      zIndex: 9, pointerEvents: 'none' }}>
    <svg viewBox='0 0 72 72' width={size} height={size} aria-hidden='true' focusable='false'
      style={{ display: 'block', overflow: 'visible' }}>
      {correct
        ? <path d={TRUE_PATH} fill='#6CCA59' stroke='#ffffff' strokeWidth={2} />
        : <path d={FALSE_PATH} transform={FALSE_TRANSFORM} fill='#E10006' stroke='#ffffff' strokeWidth={2} />}
    </svg>
  </div>
}

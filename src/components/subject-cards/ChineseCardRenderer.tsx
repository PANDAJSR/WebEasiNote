import { useEffect, useRef, useState } from 'react'
import type { HanziCardElement, HanziInfo, PronounceResource } from '../../types'
import { PronounceButton, resolvePronounceUrl } from './PronounceButton'
import { SubjectCardFrame } from './SubjectCardFrame'
import { HanziStrokeDisplay } from './HanziStrokeDisplay'
import { findPronounceSource } from './chinese-pronunciation'
import { pinyinFont, subjectStyles as styles } from './styles'
export { PinyinCardRenderer } from './PinyinCardRenderer'

function HanziCharacter({ info, resources, resourceMap, active }: {
  info: HanziInfo; resources: PronounceResource[]; resourceMap: Record<string, string>; active: boolean
}) {
  const [pinyin, setPinyin] = useState(info.pinyin || info.pinyinList[0] || '')
  return <div style={{ width: 180, height: 261, flexShrink: 0, position: 'relative' }}>
    {!info.hanzi && !active && <div style={{ position: 'absolute', top: 0, right: 0, zIndex: 2 }}>
      <PronounceButton source={findPronounceSource(resources, pinyin)} resourceMap={resourceMap} active={false}
        showInactive label="播放发音" />
    </div>}
    <div style={{ ...styles.footer, height: 56, position: 'relative', fontFamily: pinyinFont, fontSize: 30 }}>
      {info.pinyinList.length > 1 && active ? <select aria-label={`${info.hanzi} 的读音`} value={pinyin} disabled={!active}
        style={{ ...styles.flat, fontFamily: pinyinFont, fontSize: 30, letterSpacing: -1, appearance: 'none', textAlign: 'center' }}
        onChange={event => setPinyin(event.target.value)}>
        {info.pinyinList.map(value => <option key={value} value={value}>{value}</option>)}
      </select> : <span style={{ letterSpacing: -1 }}>{pinyin}</span>}
      {info.pinyinList.length > 1 && <span style={{ position: 'absolute', left: '50%', bottom: 0, transform: 'translateX(-50%)',
        fontSize: 12, lineHeight: '12px', color: '#626773' }}>▾</span>}
      {/* 官方把发音按钮固定在卡片右侧，拼音本身在卡片中居中；放进 flex 行会把拼音整体左移。 */}
      {(active || info.hanzi) && <div style={{ position: 'absolute', right: 12, top: 11, transform: 'scale(0.88)', transformOrigin: 'center' }}>
        <PronounceButton source={findPronounceSource(resources, pinyin)} resourceMap={resourceMap} active={active}
          showInactive label={`播放 ${info.hanzi} 发音`} />
      </div>}
    </div>
    <HanziStrokeDisplay key={info.hanzi} character={info.hanzi} active={active}>
      <div style={{ fontSize: 10, lineHeight: '18px', color: '#626773', minWidth: 58 }}>
        <div>笔画: {info.strokeCount ?? 0}</div><div>部首: {info.radical || '无'}</div>
      </div>
    </HanziStrokeDisplay>
  </div>
}

/**
 * 官方 `AudioConsecutivelyPlayerControl`：卡片左下 32×32 白色圆角按钮，
 * 依次播放各汉字保存的读音；有音频时才显示，播放时切换为声波图标。
 * 资源缺失的汉字跳过，不补造网络读音。
 */
function HanziConsecutivePlayer({ sources, resourceMap, active }: {
  sources: string[]; resourceMap: Record<string, string>; active: boolean
}) {
  const audio = useRef<HTMLAudioElement>(null)
  const request = useRef(0)
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState('')
  const urls = sources.map(source => resolvePronounceUrl(source, resourceMap)).filter((url): url is string => !!url)
  useEffect(() => () => { request.current++; audio.current?.pause() }, [])
  useEffect(() => {
    if (!active) { request.current++; audio.current?.pause(); setPlaying(false) }
  }, [active])
  // 官方静态预览/编辑态不显示左下连续朗读按钮，只在授课态加入并滑出。
  if (!urls.length || !active) return null
  const play = async () => {
    const node = audio.current
    if (!node || !active) return
    if (playing) { request.current++; node.pause(); setPlaying(false); return }
    const version = ++request.current
    setError('')
    setPlaying(true)
    try {
      for (const url of urls) {
        if (version !== request.current) break
        node.src = url
        node.currentTime = 0
        await node.play()
        await new Promise<void>(resolve => {
          const done = () => { node.removeEventListener('ended', done); node.removeEventListener('error', done); resolve() }
          node.addEventListener('ended', done)
          node.addEventListener('error', done)
        })
      }
      if (version === request.current) setPlaying(false)
    } catch {
      if (version === request.current) { setPlaying(false); setError('连续朗读无法播放') }
    }
  }
  return <div data-subject-control='true' data-hanzi-consecutive='true' style={{ position: 'absolute',
    left: -40, bottom: 5, width: 32, height: 32, zIndex: 3,
    animation: 'enbx-hanzi-audio-in 0.2s ease-out both' }}>
    <audio ref={audio} preload='none' />
    <div style={{ position: 'absolute', inset: 0, background: '#ffffff', borderRadius: 3,
      boxShadow: '0 0 13px #00000033' }} />
    <button type='button' aria-label='连续朗读' title={error || '连续朗读'} aria-pressed={playing}
      disabled={!active} onClick={() => void play()}
      style={{ position: 'absolute', inset: 4, border: 0, padding: 0, background: 'transparent',
        color: '#00c881', cursor: active ? 'pointer' : 'default', display: 'flex',
        alignItems: 'center', justifyContent: 'center' }}>
      <svg viewBox='0 0 24 24' width='24' height='24' aria-hidden='true' fill='currentColor'>
        <path d='M5.25 9C6.75 9 9.75 5.25 11.4 5.25v13.5c-1.65 0-4.65-3.75-6.15-3.75H4.125A1.125 1.125 0 0 1 3 13.87v-3.74C3 9.5 3.5 9 4.125 9z' />
        {playing
          ? <><path d='M15 9h2v6h-2zm4 0h2v6h-2z' /></>
          : <path fill='none' stroke='currentColor' strokeWidth='1.6' strokeLinecap='round'
            d='M15 9.2a4 4 0 0 1 0 5.6m2.8-8a8 8 0 0 1 0 10.4' />}
      </svg>
    </button>
  </div>
}

export function HanziCardRenderer({ element, scale, resourceMap, active }: {
  element: HanziCardElement; scale: number; resourceMap: Record<string, string>; active: boolean
}) {
  const readSources = element.characters
    .map(info => findPronounceSource(element.pronounceList, info.pinyin || info.pinyinList[0] || ''))
    .filter(Boolean)
  return <SubjectCardFrame element={element} scale={scale} active={active} label="汉字卡片"
    designWidth={180 * Math.max(1, element.characters.length)} designHeight={261}>
    <style>{`@keyframes enbx-hanzi-audio-in {
      from { opacity: 0; transform: translateX(0); }
      to { opacity: 1; transform: translateX(-4px); }
    }`}</style>
    <div style={{ display: 'flex' }}>
      {element.characters.map((info, index) => <HanziCharacter key={`${index}-${info.hanzi}`} info={info}
        resources={element.pronounceList} resourceMap={resourceMap} active={active} />)}
    </div>
    <HanziConsecutivePlayer sources={readSources} resourceMap={resourceMap} active={active} />
  </SubjectCardFrame>
}

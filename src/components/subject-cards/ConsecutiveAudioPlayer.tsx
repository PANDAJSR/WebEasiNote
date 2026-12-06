import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { resolvePronounceUrl } from './PronounceButton'

/**
 * 官方 `AudioConsecutivelyPlayerControl`：32×32 白色圆角按钮 + 绿色播放/声波图标。
 * 汉字卡放在左下 `-40px`，拼音卡贴卡片左下；只在授课态有音频时显示。
 * 依次播放保存的读音，缺资源的条目跳过，不补造网络读音。
 */
export function ConsecutiveAudioPlayer({ sources, resourceMap, active, label, style }: {
  sources: string[]; resourceMap: Record<string, string>; active: boolean
  label: string; style?: CSSProperties
}) {
  const audio = useRef<HTMLAudioElement>(null)
  const request = useRef(0)
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState('')
  const urls = sources.map(source => resolvePronounceUrl(source, resourceMap))
    .filter((url): url is string => !!url)
  useEffect(() => () => { request.current++; audio.current?.pause() }, [])
  useEffect(() => {
    if (!active) { request.current++; audio.current?.pause(); setPlaying(false) }
  }, [active])
  if (!urls.length || !active) return null
  const play = async () => {
    const node = audio.current
    if (!node) return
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
          const done = () => {
            node.removeEventListener('ended', done)
            node.removeEventListener('error', done)
            resolve()
          }
          node.addEventListener('ended', done)
          node.addEventListener('error', done)
        })
      }
      if (version === request.current) setPlaying(false)
    } catch {
      if (version === request.current) { setPlaying(false); setError('连续朗读无法播放') }
    }
  }
  return <div data-subject-control='true' data-consecutive-audio='true'
    style={{ position: 'absolute', width: 32, height: 32, zIndex: 3,
      animation: 'enbx-consecutive-audio-in 0.2s ease-out both', ...style }}>
    <style>{`@keyframes enbx-consecutive-audio-in {
      from { opacity: 0; transform: translateX(0); }
      to { opacity: 1; transform: translateX(-4px); }
    }`}</style>
    <audio ref={audio} preload='none' />
    <div style={{ position: 'absolute', inset: 0, background: '#ffffff', borderRadius: 3,
      boxShadow: '0 0 13px #00000033' }} />
    <button type='button' aria-label={label} title={error || label} aria-pressed={playing}
      onClick={() => void play()}
      style={{ position: 'absolute', inset: 4, border: 0, padding: 0, background: 'transparent',
        color: '#00c881', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <svg viewBox='0 0 24 24' width='24' height='24' aria-hidden='true' fill='currentColor'>
        <path d='M5.25 9C6.75 9 9.75 5.25 11.4 5.25v13.5c-1.65 0-4.65-3.75-6.15-3.75H4.125A1.125 1.125 0 0 1 3 13.87v-3.74C3 9.5 3.5 9 4.125 9z' />
        {playing
          ? <path d='M15 9h2v6h-2zm4 0h2v6h-2z' />
          : <path fill='none' stroke='currentColor' strokeWidth='1.6' strokeLinecap='round'
            d='M15 9.2a4 4 0 0 1 0 5.6m2.8-8a8 8 0 0 1 0 10.4' />}
      </svg>
    </button>
  </div>
}

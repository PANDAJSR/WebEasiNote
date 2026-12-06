import { useState } from 'react'
import type { HanziCardElement, HanziInfo, PronounceResource } from '../../types'
import { PronounceButton } from './PronounceButton'
import { ConsecutiveAudioPlayer } from './ConsecutiveAudioPlayer'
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

export function HanziCardRenderer({ element, scale, resourceMap, active }: {
  element: HanziCardElement; scale: number; resourceMap: Record<string, string>; active: boolean
}) {
  const readSources = element.characters
    .map(info => findPronounceSource(element.pronounceList, info.pinyin || info.pinyinList[0] || ''))
    .filter(Boolean)
  return <SubjectCardFrame element={element} scale={scale} active={active} label="汉字卡片"
    designWidth={180 * Math.max(1, element.characters.length)} designHeight={261}>
    <div style={{ display: 'flex' }}>
      {element.characters.map((info, index) => <HanziCharacter key={`${index}-${info.hanzi}`} info={info}
        resources={element.pronounceList} resourceMap={resourceMap} active={active} />)}
    </div>
    <ConsecutiveAudioPlayer sources={readSources} resourceMap={resourceMap} active={active}
      label='连续朗读' style={{ left: -40, bottom: 5 }} />
  </SubjectCardFrame>
}

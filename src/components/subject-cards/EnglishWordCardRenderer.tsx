import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import type { EnglishWordCardElement, EnglishWordContentType, WordSemantic } from '../../types'
import { PronounceButton } from './PronounceButton'
import { SubjectCardFrame } from './SubjectCardFrame'
import { brand, subjectStyles as styles } from './styles'

const tabs: [EnglishWordContentType, string][] = [
  ['Semantic', '释义'], ['Phrase', '词组'], ['Sentence', '例句'], ['Synonym', '近义词']
]

function Semantics({ items }: { items: WordSemantic[] }) {
  return <>{items.map((item, index) => <div key={index} style={styles.entry}>
    {item.partOfSpeech && <span style={styles.secondary}>{item.partOfSpeech} </span>}{item.semantic}
  </div>)}</>
}

/** 卡片本体和“详情”弹窗共用的四栏目内容。 */
function WordSections({ element, active, resourceMap, tab, setTab }: {
  element: EnglishWordCardElement; active: boolean; resourceMap: Record<string, string>
  tab: EnglishWordContentType; setTab: (value: EnglishWordContentType) => void
}) {
  const items = tab === 'Phrase' ? element.phrases : element.sentences
  const count = tab === 'Semantic' ? element.semantics.length
    : tab === 'Synonym' ? element.synonyms.length : items.length
  return <>
    <div role="tablist" aria-label="词条内容" style={styles.tabs}>
      {tabs.map(([type, label]) => <button key={type} type="button" role="tab" aria-selected={type === tab}
        disabled={!active} style={{ ...styles.tab, color: type === tab ? brand : '#191d26', borderBottomColor: type === tab ? brand : 'transparent' }}
        onClick={() => setTab(type)}>{label}</button>)}
    </div>
    <div role="tabpanel" aria-label={tabs.find(([type]) => type === tab)?.[1]} style={styles.content}>
      {count === 0 && <span style={styles.secondary}>暂无内容</span>}
      {tab === 'Semantic' && <Semantics items={element.semantics} />}
      {(tab === 'Phrase' || tab === 'Sentence') && items.map((item, index) => <div key={index} style={styles.entry}>
        <div>{tab === 'Sentence' && `${index + 1}. `}{item.text}</div><div>{item.translation}</div>
      </div>)}
      {tab === 'Synonym' && element.synonyms.map((item, index) => <div key={index} style={styles.entry}>
        <strong style={{ fontSize: 30 }}>{item.word}</strong> <span>{item.soundmark}</span>{' '}
        <PronounceButton source={item.pronounceSource} resourceMap={resourceMap} active={active}
          showInactive label={`播放 ${item.word} 发音`} />
        <Semantics items={item.semantics} />
      </div>)}
      {element.remark && <div style={styles.secondary}>{element.remark}</div>}
    </div>
  </>
}

/** 官方 `EditWordPageButton` 的“详情”页：当前以弹窗形式复用四栏目内容。 */
function WordDetailsDialog({ element, active, resourceMap, onClose }: {
  element: EnglishWordCardElement; active: boolean; resourceMap: Record<string, string>; onClose: () => void
}) {
  const [tab, setTab] = useState(element.currentContentType)
  return createPortal(<section role="dialog" aria-label={`${element.word} 单词详情`}
    data-subject-control="true" data-prevent-swipe="true"
    onClick={event => event.stopPropagation()}
    onKeyDown={event => { event.stopPropagation(); if (event.key === 'Escape') onClose() }}
    style={styles.dialog}>
    <header style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 20, borderBottom: '1px solid #eceef3' }}>
      <strong style={{ fontSize: 40 }}>{element.word}</strong>
      {element.soundmark && <span style={{ fontSize: 22, color: '#626773' }}>{element.soundmark}</span>}
      <PronounceButton source={element.pronounceSource} resourceMap={resourceMap} active={active} showInactive />
      <span style={{ flex: 1 }} />
      <button type="button" style={styles.button} onClick={onClose}>关闭</button>
    </header>
    <WordSections element={element} active={active} resourceMap={resourceMap} tab={tab} setTab={setTab} />
  </section>, document.body)
}

export function EnglishWordCardRenderer({ element, scale, resourceMap, active }: {
  element: EnglishWordCardElement; scale: number; resourceMap: Record<string, string>; active: boolean
}) {
  const [collapsed, setCollapsed] = useState(element.isCollapsed)
  const [tab, setTab] = useState(element.currentContentType)
  const [detailsOpen, setDetailsOpen] = useState(false)
  useEffect(() => { if (!active) setDetailsOpen(false) }, [active])
  return <>
    <SubjectCardFrame element={element} scale={scale} active={active} label={`英汉词典 ${element.word}`}
      style={{ height: collapsed ? 98 * element.scaleRatio : element.height, overflow: 'hidden' }}>
      <div style={{ width: element.width / element.scaleRatio, height: collapsed ? 98 : element.height / element.scaleRatio,
        transform: `scale(${element.scaleRatio})`, transformOrigin: 'top left', display: 'flex', flexDirection: 'column' }}>
      <header style={styles.header}>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 12, whiteSpace: 'nowrap' }}>
          <strong style={{ fontSize: 48, marginBottom: 8, overflow: 'hidden', textOverflow: 'ellipsis' }}>{element.word}</strong>
          {element.soundmark && <span style={{ fontSize: 24, marginBottom: 4 }}>{element.soundmark}</span>}
          <PronounceButton source={element.pronounceSource} resourceMap={resourceMap} active={active} showInactive />
        </div>
        <button type="button" disabled={!active} aria-label="单词详情" title="单词详情"
          onClick={() => setDetailsOpen(true)}
          style={{ height: 30, minWidth: 30, padding: '0 12px', marginLeft: 12, boxSizing: 'border-box',
            border: '1px solid #dbdee4', borderRadius: 16, background: 'transparent', color: '#626773',
            display: 'flex', alignItems: 'center', gap: 4, fontSize: 14, cursor: active ? 'pointer' : 'default' }}>
          <svg viewBox="0 0 15 15" width="14" height="14" aria-hidden="true" fill="currentColor">
            <path d="M9 0h5v5L9 0zM14 13.125V6H12.06C10.37 6 9 4.633 9 2.948V0H2C.884 0 0 .848 0 1.875v11.25C0 14.152.884 15 2 15h10c1.07 0 2-.848 2-1.875zM7.259 5H6.74A.74.74 0 0 0 6 5.74V8H3.65A.65.65 0 0 0 3 8.65v.7c0 .359.29.65.65.65H6v2.259c0 .409.332.741.74.741h.519A.74.74 0 0 0 8 12.259V10h2.35c.359 0 .65-.291.65-.65v-.7a.65.65 0 0 0-.65-.65H8V5.74A.74.74 0 0 0 7.259 5z" />
          </svg>
          <span>详情</span>
        </button>
        <button type="button" style={{ ...styles.button, borderRadius: 16, width: 30, height: 30, marginLeft: 12 }}
          disabled={!active} aria-expanded={!collapsed}
          aria-label={collapsed ? '展开词典' : '收起词典'} onClick={() => setCollapsed(value => !value)}>
          <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true" fill="currentColor">
            <path d={collapsed
              ? 'M6.63241967,8.65239308L3.75150369,5.84392414 2.19455845,7.43990343C1.53383536,8.10504048,0.999999978,7.88306982,1,6.94633655L1.00000012,1.84707525C1.00000013,1.3789899,1.37673188,1,1.84145403,1L6.90687561,1C7.83604704,1,8.05690349,1.53839494,7.39716705,2.20253875L5.77258527,3.79833474 8.65350112,6.60680367C9.11708867,7.07348826,9.11390784,8.18891056,8.65350112,8.65239308 8.19427206,9.11469006 7.09398946,9.11704639 6.63241967,8.65239308z M10.6456192,15.8024328L12.2844999,14.1832099 9.34418141,11.2156375C8.88369446,10.7508823 8.88685399,9.86062924 9.34418141,9.39906282 9.80033905,8.93867704 10.7595324,8.838453 11.2180151,9.30118536L14.1583335,12.2687578 15.813431,10.5867203C16.4697349,9.92433303,16.9999999,10.145386,16.9999999,11.0782467L17,16.1564267C17,16.6225769,16.625788,17,16.164174,17L11.1326315,17C10.2096746,17,9.99029529,16.4638309,10.6456192,15.8024328z'
              : 'M16.3364721,18.6089422L13.0954417,15.4494147 11.3438783,17.2448914C10.6005648,17.9931705,9.99999998,17.7434535,10,16.6896286L10.0000001,10.9529597C10.0000001,10.4263636,10.4238234,10,10.9466358,10L16.6452351,10C17.6905529,10,17.9390164,10.6056943,17.1968129,11.3528561L15.3691584,13.1481266 18.6101888,16.3076541C19.1317248,16.8326743,19.1281463,18.0875244,18.6101888,18.6089422 18.0935561,19.1290263,16.8557381,19.1316772,16.3364721,18.6089422z M2.85132158,8.65273686L4.6950624,6.83111114 1.38720409,3.49259224C0.869156265,2.96974262,0.872710733,1.96820789,1.38720409,1.44894567 1.90038143,0.931011668,2.97947399,0.818259623,3.49526698,1.33883353L6.80312523,4.6773525 8.66510984,2.78506032C9.40345178,2.03987465,9.99999985,2.28855927,9.99999987,3.3380275L10,9.05098005C10,9.57539903,9.57901147,10,9.05969577,10L3.39921039,10C2.36088394,10,2.1140822,9.39680975,2.85132158,8.65273686z'} />
          </svg>
        </button>
      </header>
      {!collapsed && <WordSections element={element} active={active} resourceMap={resourceMap} tab={tab} setTab={setTab} />}
      </div>
    </SubjectCardFrame>
    {active && detailsOpen && <WordDetailsDialog element={element} active={active} resourceMap={resourceMap}
      onClose={() => setDetailsOpen(false)} />}
  </>
}

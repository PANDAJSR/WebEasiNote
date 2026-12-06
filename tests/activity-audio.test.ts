import assert from 'node:assert/strict'
import { test } from 'node:test'
import { playActivityAudio, startActivityMusic, stopActivityMusic } from '../src/viewer/activities/activity-audio'

class FakeAudio {
  static created: FakeAudio[] = []
  src: string
  preload = ''
  loop = false
  volume = 1
  currentTime = 0
  paused = true
  plays = 0
  constructor(src: string) {
    this.src = src
    FakeAudio.created.push(this)
  }
  pause() { this.paused = true }
  play() { this.plays++; this.paused = false; return Promise.resolve() }
}

Object.assign(globalThis, { Audio: FakeAudio })

const find = (suffix: string) => FakeAudio.created.find(audio => audio.src.endsWith(`activity-audio/${suffix}`))

test('活动音效按官方类名和 IsPlayAudio 开关映射到安装目录音频', () => {
  const classify = { key: 'Classify', isPlayAudio: true }
  playActivityAudio(classify, 'DragIn')
  assert.equal(find('get_in.mp3')?.plays, 1)
  playActivityAudio(classify, 'DragLeave')
  assert.equal(find('moveback.wav')?.plays, 1)
  playActivityAudio(classify, 'AllTrue')
  assert.equal(find('victory.mp3')?.plays, 1)
  playActivityAudio(classify, 'Reset')
  assert.equal(find('click.mp3')?.plays, 1)
  const before = FakeAudio.created.length
  playActivityAudio({ key: 'Classify', isPlayAudio: false }, 'DragIn')
  assert.equal(FakeAudio.created.length, before)
  playActivityAudio(classify, 'NoSuchEvent' as never)
  assert.equal(FakeAudio.created.length, before)
})

test('配对与选择使用官方专用音效，循环音乐可停止', () => {
  const match = { key: 'TextMatch', isPlayAudio: true }
  playActivityAudio(match, 'CheckAnswer_Wrong')
  assert.equal(find('moveback.wav')?.plays, 2)
  const choice = { key: 'Choice', isPlayAudio: true }
  playActivityAudio(choice, 'ClickCorrect')
  assert.equal(find('Choice/click_correct.mp3')?.plays, 1)
  startActivityMusic(choice, 'BackgroundMusic')
  const music = find('Choice/bgm.mp3')!
  assert.equal(music.loop, true)
  assert.equal(music.plays, 1)
  assert.equal(music.paused, false)
  stopActivityMusic()
  assert.equal(music.paused, true)
  assert.equal(music.loop, false)
})

import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  isRandomizedLinesTransition,
  randomizedLinesDirection
} from '../src/components/slide-viewer/constants'
import { buildRandomizedLinesMask } from '../src/components/slide-viewer/randomized-lines-animation'

test('RandomizedLinesHorizontal/Vertical 正确识别并生成逐条揭示遮罩', () => {
  assert.equal(randomizedLinesDirection('RandomizedLinesHorizontal'), 'Horizontal')
  assert.equal(randomizedLinesDirection('RandomizedLinesVertical'), 'Vertical')
  assert.equal(randomizedLinesDirection('Fade'), null)
  assert.equal(isRandomizedLinesTransition('RandomizedLinesVertical'), true)
  assert.equal(isRandomizedLinesTransition('CircleOut'), false)

  const empty = decodeURIComponent(buildRandomizedLinesMask('Horizontal', 0))
  assert.equal((empty.match(/<rect/g) || []).length, 0)
  const half = decodeURIComponent(buildRandomizedLinesMask('Horizontal', 20))
  assert.equal((half.match(/<rect/g) || []).length, 20)
  const full = decodeURIComponent(buildRandomizedLinesMask('Vertical', 40))
  assert.equal((full.match(/<rect/g) || []).length, 40)
  assert.match(full, /<rect x="\d+" y="0" width="1" height="40"\/>/)
})

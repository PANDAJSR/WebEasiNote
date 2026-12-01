import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { compareImages, decodeImage } from '../scripts/visual-diff/metrics'

// 私有课件截图不提交；存在本地历史报告时额外校准，不存在时显式跳过。
const directory = path.resolve('artifacts/visual-diff')
for (const fixture of [
  { name: '图片兼容性第 2 页弱边缘不产生重点框', prefix: 'c2952c48649e5333/page-0002', major: false },
  { name: '三个形状的细微边缘不产生重点框', prefix: '5325c2c0c5290d0f/page-0008', major: false },
  { name: '地球背景错误仍标记明显差异', prefix: '5325c2c0c5290d0f/page-0017', major: true }
]) {
  const referencePath = path.join(directory, `${fixture.prefix}-official.png`)
  const actualPath = path.join(directory, `${fixture.prefix}-weben.png`)
  test(fixture.name, { skip: !existsSync(referencePath) || !existsSync(actualPath) }, async () => {
    const reference = await decodeImage(await readFile(referencePath))
    const actual = await decodeImage(await readFile(actualPath))
    const result = compareImages(reference.pixels, actual.pixels, reference.width, reference.height)
    if (fixture.major) assert.ok(result.regions.some(region => region.level === 'major'))
    else assert.ok(result.regions.every(region => region.level === 'minor'))
  })
}

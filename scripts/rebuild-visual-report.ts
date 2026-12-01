import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { writeVisualReport } from './visual-diff/write-report'
import type { VisualReport } from './visual-diff/report'
import { compareImages, decodeImage, drawAnnotations } from './visual-diff/metrics'

const { values, positionals } = parseArgs({ allowPositionals: true, options: { recompare: { type: 'boolean' } } })
const output = path.resolve(positionals[0] ?? 'artifacts/visual-diff')
const report: VisualReport = JSON.parse(await readFile(path.join(output, 'report.json'), 'utf8'))
if (values.recompare) for (const row of report.pages) {
  if (row.status !== 'ok' || !row.images) continue
  const reference = await decodeImage(await readFile(path.join(output, row.images.reference)))
  const actualBytes = await readFile(path.join(output, row.images.actual))
  const actual = await decodeImage(actualBytes)
  if (reference.width !== actual.width || reference.height !== actual.height) throw new Error('已有截图尺寸不一致')
  const result = compareImages(reference.pixels, actual.pixels, actual.width, actual.height, report.options)
  await writeFile(path.join(output, row.images.annotated), await drawAnnotations(actualBytes, actual.width, actual.height, result))
  const { heat: _heat, annotationMask: _mask, ...metrics } = result
  Object.assign(row, metrics)
  console.log(`第 ${row.page} 页：${result.regions.filter(region => region.level !== 'minor').length} 个重点区域，${result.regions.filter(region => region.level === 'minor').length} 个细微区域`)
}
await writeVisualReport(output, report)
console.log(`已重建包含内嵌图片的报告：${path.join(output, 'index.html')}`)

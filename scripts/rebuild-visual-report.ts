import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { writeVisualReport } from './visual-diff/write-report'
import type { VisualReport } from './visual-diff/report'

const output = path.resolve(process.argv[2] ?? 'artifacts/visual-diff')
const report: VisualReport = JSON.parse(await readFile(path.join(output, 'report.json'), 'utf8'))
await writeVisualReport(output, report)
console.log(`已重建包含内嵌图片的报告：${path.join(output, 'index.html')}`)

import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { htmlReport, type VisualReport } from './report'

/** HTML 自带预览图片，不依赖 file/HTTP 相对资源；原始 PNG 另存供精确检查。 */
export async function writeVisualReport(output: string, report: VisualReport, cache = new Map<string, string>()) {
  for (const row of report.pages) for (const imagePath of Object.values(row.images ?? {})) {
    if (cache.has(imagePath)) continue
    const image = await loadImage(await readFile(path.join(output, imagePath)))
    const canvas = createCanvas(image.width, image.height), context = canvas.getContext('2d')
    context.fillStyle = '#fff'; context.fillRect(0, 0, image.width, image.height)
    context.drawImage(image, 0, 0)
    cache.set(imagePath, `data:image/jpeg;base64,${canvas.toBuffer('image/jpeg', 90).toString('base64')}`)
  }
  await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2))
  await writeFile(path.join(output, 'index.html'), htmlReport(report, cache))
}

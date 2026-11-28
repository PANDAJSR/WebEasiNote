import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvas } from '@napi-rs/canvas'
import { compareImages } from '../scripts/visual-diff/metrics'
import { htmlReport } from '../scripts/visual-diff/report'

function image(draw: (context: ReturnType<ReturnType<typeof createCanvas>['getContext']>) => void) {
  const canvas = createCanvas(128, 96), context = canvas.getContext('2d')
  context.fillStyle = '#fff'; context.fillRect(0, 0, 128, 96)
  draw(context)
  return context.getImageData(0, 0, 128, 96).data
}
const rectangle = (offset = 0, color = '#111') => image(context => {
  context.fillStyle = color; context.fillRect(24 + offset, 24, 48, 32)
})
const compare = (a: Uint8ClampedArray, b: Uint8ClampedArray, shift = 1) => compareImages(a, b, 128, 96, { shift })

test('相同图像为零差异；灰度噪声不会误标为区域', () => {
  const original = rectangle()
  const same = compare(original, original)
  assert.equal(same.score, 0); assert.ok(Math.abs(same.ssim - 1) < 1e-12); assert.equal(same.regions.length, 0)
  const noise = new Uint8ClampedArray(original)
  for (let i = 0; i < noise.length; i += 4) for (let c = 0; c < 3; c++) noise[i + c] = Math.max(0, noise[i + c] - i % 3)
  assert.equal(compare(original, noise).affectedPercent, 0)
})

test('容忍一像素偏移但保留较大偏移与元素缺失', () => {
  const reference = rectangle(), tiny = compare(reference, rectangle(1)), large = compare(reference, rectangle(12))
  assert.ok(tiny.score < compare(reference, rectangle(1), 0).score * 0.3)
  assert.ok(tiny.score < large.score * 0.1)
  const missing = compare(reference, image(() => {}))
  assert.ok(missing.score > 3); assert.ok(missing.affectedPercent > 10)
  const region = missing.regions[0]
  assert.ok(region.x <= 24 && region.y <= 24 && region.x + region.width >= 72 && region.y + region.height >= 56)
})

test('等亮度颜色差异仍被识别；交换两图不改变分数', () => {
  const a = rectangle(0, '#ff0000'), b = rectangle(0, '#004c00')
  const ab = compare(a, b), ba = compare(b, a)
  assert.ok(ab.score > 1); assert.ok(ab.regions.length > 0)
  assert.ok(Math.abs(ab.score - ba.score) < 1e-8)
})

test('孤立噪点过滤只影响标注，不能隐去真实分数', () => {
  const blank = image(() => {}), dot = image(context => { context.fillStyle = '#000'; context.fillRect(50, 50, 2, 2) })
  const result = compareImages(blank, dot, 128, 96, { minRegionPixels: 100 })
  assert.equal(result.regions.length, 0); assert.ok(result.score > 0); assert.ok(result.affectedPercent > 0)
  assert.throws(() => compareImages(blank, dot, 128, 96, { shift: -1 }))
  assert.throws(() => compareImages(blank, dot, 1, 1))
})

test('报告转义来自文件名和日志的 HTML', () => {
  const html = htmlReport({ version: 1, generatedAt: '', environment: { platform: '', browser: '', mode: '' },
    options: { tolerance: 0.06, shift: 1, tileSize: 16, minRegionPixels: 24, timeout: 1000, settle: 0, maxPages: 1 },
    pages: [{ file: '<img src=x onerror=alert(1)>', status: 'error', error: '<script>bad()</script>' }] })
  assert.ok(!html.includes('<img src=x')); assert.ok(html.includes('&lt;script&gt;bad()&lt;/script&gt;'))
})

test('报告使用内嵌预览且默认展开第一页，原始 PNG 保留独立链接', () => {
  const preview = 'data:image/jpeg;base64,dGVzdA=='
  const images = { reference: 'page-official.png', actual: 'page-weben.png', annotated: 'page-diff.png' }
  const html = htmlReport({ version: 1, generatedAt: '', environment: { platform: '', browser: '', mode: '' },
    options: { tolerance: 0.06, shift: 1, tileSize: 16, minRegionPixels: 24, timeout: 1000, settle: 0, maxPages: 1 },
    pages: [{ file: 'test.enbx', page: 1, status: 'ok', score: 1, affectedPercent: 2, ssim: 0.9, images }] },
  new Map(Object.values(images).map(image => [image, preview])))
  assert.equal((html.match(/src="data:image\/jpeg;base64,dGVzdA=="/g) ?? []).length, 3)
  assert.ok(html.includes('<details open>'))
  assert.ok(html.includes('href="page-official.png" target="_blank"'))
  assert.ok(html.includes('id="expand"')); assert.ok(html.includes('id="image-viewer"'))
})

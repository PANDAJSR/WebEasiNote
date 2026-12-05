import { readFile, writeFile, mkdir, readdir, stat } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { parseArgs } from 'node:util'
import { createServer } from 'vite'
import { chromium, type Page } from 'playwright'
import JSZip from 'jszip'
import { compareImages, decodeImage, defaults, drawAnnotations } from './visual-diff/metrics'
import type { VisualReport } from './visual-diff/report'
import { writeVisualReport } from './visual-diff/write-report'
import type { visualHarness } from './visual-diff/harness'

declare global { interface Window { visualHarness: typeof visualHarness } }
const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  output: { type: 'string', short: 'o' }, tolerance: { type: 'string' }, shift: { type: 'string' },
  'tile-size': { type: 'string' }, 'min-region-pixels': { type: 'string' }, timeout: { type: 'string' },
  settle: { type: 'string' }, 'max-pages': { type: 'string' }, 'fail-score': { type: 'string' },
  channel: { type: 'string' }, previews: { type: 'string' }, help: { type: 'boolean', short: 'h' }
} })
if (values.help || !positionals.length) {
  console.log(`用法：pnpm compare:rendering <ENBX 文件或目录> [更多文件/目录] --output artifacts/visual-diff
递归扫描目录；支持 --max-pages 10（每份课件） --tolerance 0.06 --shift 1
--tile-size 16 --min-region-pixels 24 --timeout 60000 --settle 500
--channel msedge（使用本机 Edge） --fail-score 5（差异超限退出码 1）
--previews artifacts/official（外部官方预览目录，按课件名分组，如 <课件名>/Slide_0.png）
错误退出码 2；缺少官方逐页预览会跳过。报告包含课件截图，请保存在本地。`)
  process.exit(values.help ? 0 : 2)
}
const numeric = (name: keyof typeof values, fallback: number) => {
  const value = values[name] === undefined ? fallback : Number(values[name])
  if (!Number.isFinite(value)) throw new Error(`无效参数 --${name}`)
  return value
}
const options = { tolerance: numeric('tolerance', defaults.tolerance), shift: numeric('shift', defaults.shift),
  tileSize: numeric('tile-size', defaults.tileSize), minRegionPixels: numeric('min-region-pixels', defaults.minRegionPixels),
  timeout: numeric('timeout', 60000), settle: numeric('settle', 500), maxPages: numeric('max-pages', Number.MAX_SAFE_INTEGER),
  failScore: values['fail-score'] === undefined ? undefined : numeric('fail-score', 0) }
// 提前验证所有参数，防止批次执行后才发现配置错误。
compareImages(new Uint8ClampedArray(4), new Uint8ClampedArray(4), 1, 1, options)
if (options.timeout < 1000 || options.settle < 0 || !Number.isInteger(options.maxPages) || options.maxPages < 1
  || options.settle > options.timeout / 2 || (options.failScore !== undefined && (options.failScore < 0 || options.failScore > 100))) {
  throw new Error('timeout 至少 1000，settle 不得超过 timeout 一半，max-pages 必须为正整数，fail-score 为 0–100')
}
const root = fileURLToPath(new URL('..', import.meta.url))
const output = path.resolve(values.output ?? 'artifacts/visual-diff')
const previewRoot = values.previews ? path.resolve(values.previews) : undefined
const files = new Set<string>()
async function collect(input: string) {
  const info = await stat(input)
  if (info.isDirectory()) {
    for (const entry of await readdir(input, { withFileTypes: true })) {
      // 不跟随符号链接，避免递归循环。
      if (entry.isDirectory() || entry.isFile() && entry.name.toLowerCase().endsWith('.enbx')) await collect(path.join(input, entry.name))
    }
  } else if (info.isFile() && input.toLowerCase().endsWith('.enbx')) files.add(path.resolve(input))
}
for (const input of positionals) await collect(path.resolve(input))
if (!files.size) throw new Error('未找到 ENBX 文件')
await mkdir(output, { recursive: true })
const report: VisualReport = { version: 1, generatedAt: new Date().toISOString(), options,
  environment: { platform: process.platform, browser: '', mode: 'saved-static-edit' }, pages: [] }
const previewCache = new Map<string, string>()
const save = () => writeVisualReport(output, report, previewCache)

async function screenshot(page: Page) {
  const locator = page.locator('#visual-slide')
  // 等待内嵌/异步字体解码完成，避免截到回退字形的首帧。
  await page.evaluate(() => document.fonts.ready).catch(() => undefined)
  await page.waitForTimeout(options.settle)
  let previous = '', identical = 0
  let image: Buffer = Buffer.alloc(0)
  const deadline = Date.now() + options.timeout
  while (Date.now() < deadline) {
    image = await locator.screenshot({ animations: 'disabled', timeout: options.timeout })
    const hash = createHash('sha256').update(image).digest('hex')
    identical = hash === previous ? identical + 1 : 0
    if (identical >= 2) return { image, stable: true }
    previous = hash
    await page.waitForTimeout(200)
  }
  return { image, stable: false }
}

let inputBytes: Buffer | undefined
const server = await createServer({ root, configFile: false, esbuild: { jsx: 'automatic' }, logLevel: 'warn',
  server: { host: '127.0.0.1', port: 0, open: false, hmr: false,
    watch: { ignored: [`${output.replace(/\\/g, '/')}/**`] } },
  plugins: [{ name: 'visual-diff-input', configureServer(server) {
    server.middlewares.use('/__visual_input__', (_request, response) => {
      response.setHeader('Content-Type', 'application/octet-stream')
      if (!inputBytes) { response.statusCode = 404; response.end(); return }
      response.end(inputBytes)
    })
  } }] })
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined
try {
  await server.listen()
  // 官方预览由 WPF 渲染，文本使用灰度抗锯齿；Chromium 默认在 Windows 上使用
  // LCD 次像素抗锯齿（红蓝彩边），会让字符边缘产生系统性差异。截图环境关闭
  // LCD 文本后与官方使用同一种抗锯齿模式，比较的是真实的字形/排版而非 AA 模式。
  browser = await chromium.launch({ channel: values.channel, args: ['--disable-lcd-text'] })
  report.environment.browser = browser.version()
  const base = server.resolvedUrls!.local[0]
  for (const file of [...files].sort()) {
    const context = await browser.newContext({ deviceScaleFactor: 1, viewport: { width: 1280, height: 720 },
      reducedMotion: 'reduce', locale: 'zh-CN' })
    const messages: string[] = []
    // 课件中的外部 URL 不参与可复现的本地比较，缺失情况明确记录。
    await context.route('**/*', route => {
      const url = route.request().url()
      if (url.startsWith(base) || /^(blob:|data:)/.test(url)) return route.continue()
      messages.push(`已阻止外部资源：${new URL(url).origin}`)
      return route.abort()
    })
    const page = await context.newPage()
    page.setDefaultTimeout(options.timeout)
    page.on('pageerror', error => messages.push(error.message))
    page.on('console', message => { if (['error', 'warning'].includes(message.type())) messages.push(message.text().slice(0, 500)) })
    try {
      inputBytes = await readFile(file)
      const zip = await JSZip.loadAsync(inputBytes)
      const slidePaths = Object.keys(zip.files).filter(name => /^Slides\/Slide_\d+\.xml$/.test(name))
        .sort((a, b) => Number(a.match(/_(\d+)/)![1]) - Number(b.match(/_(\d+)/)![1]))
      if (!slidePaths.length) throw new Error('课件无可解析的页面 XML')
      await page.goto(`${base}scripts/visual-diff/runner.html`)
      await page.waitForFunction(() => !!window.visualHarness)
      const metadata = await page.evaluate(timeout => Promise.race([window.visualHarness.load(),
        new Promise<never>((_resolve, reject) => setTimeout(() => reject(new Error('课件加载超时')), timeout))]), options.timeout)
      const loadWarnings = messages.map(message => `课件加载阶段（可能涉及其他页面）：${message}`)
      const directory = createHash('sha256').update(file).digest('hex').slice(0, 16)
      await mkdir(path.join(output, directory), { recursive: true })
      const externalPreviewDir = previewRoot
        ? path.join(previewRoot, path.basename(file, path.extname(file)))
        : undefined
      for (const [index, slidePath] of slidePaths.slice(0, options.maxPages).entries()) {
        const embedded = zip.file(slidePath.replace('Slides/', 'SlideThumbnails/').replace('.xml', '.png'))
        const previewName = slidePath.replace('Slides/', '').replace('.xml', '.png')
        const external = externalPreviewDir ? path.join(externalPreviewDir, previewName) : undefined
        const externalBytes = external ? await readFile(external).catch(() => undefined) : undefined
        const preview = embedded ? await embedded.async('nodebuffer') : externalBytes
        if (!preview) {
          report.pages.push({ file, page: index + 1, status: 'skipped', error: '缺少官方逐页预览图' })
          await save(); continue
        }
        const before = messages.length
        try {
          const referenceBytes = preview
          const reference = await decodeImage(referenceBytes)
          if (reference.width * reference.height > 16_777_216) throw new Error('预览超过 1600 万像素，跳过以限制内存')
          await page.setViewportSize({ width: reference.width, height: reference.height })
          const details = await page.evaluate(({ index, width, height, timeout }) => Promise.race([
            window.visualHarness.render(index, width, height),
            new Promise<never>((_resolve, reject) => setTimeout(() => reject(new Error('页面渲染超时')), timeout))
          ]), { index, width: reference.width, height: reference.height, timeout: options.timeout })
          const capture = await screenshot(page)
          const actual = await decodeImage(capture.image)
          const result = compareImages(reference.pixels, actual.pixels, reference.width, reference.height, options)
          const prefix = `${directory}/page-${String(index + 1).padStart(4, '0')}`
          const images = { reference: `${prefix}-official.png`, actual: `${prefix}-weben.png`, annotated: `${prefix}-diff.png` }
          await writeFile(path.join(output, images.reference), referenceBytes)
          await writeFile(path.join(output, images.actual), capture.image)
          await writeFile(path.join(output, images.annotated), await drawAnnotations(capture.image, actual.width, actual.height, result))
          const warnings = messages.slice(before)
          warnings.push(...loadWarnings)
          if (!capture.stable) warnings.push('截图在超时前仍在变化，分数可能包含动态状态差异')
          if (details.brokenImages) warnings.push(`${details.brokenImages} 张图片加载失败`)
          const meta = metadata[index]
          if (meta.animations || meta.types.some(type => ['video', 'audio', 'flash', 'activity', 'solarSystem'].includes(type))) {
            warnings.push('包含动画或动态内容，请检查官方预览与静态截图的状态是否一致')
          }
          const { heat: _heat, annotationMask: _mask, ...metrics } = result
          report.pages.push({ file, page: index + 1, status: 'ok', ...metrics, width: actual.width, height: actual.height,
            images, warnings: [...new Set(warnings)], metadata: { ...meta, ...details } })
          console.log(`${path.basename(file)} 第 ${index + 1} 页：差异 ${result.score.toFixed(2)}，面积 ${result.affectedPercent.toFixed(2)}%，${result.regions.filter(region => region.level !== 'minor').length} 个重点区域，${result.regions.filter(region => region.level === 'minor').length} 个细微区域`)
        } catch (error) {
          report.pages.push({ file, page: index + 1, status: 'error', error: String(error), warnings: messages.slice(before) })
          console.error(`${path.basename(file)} 第 ${index + 1} 页失败：${error}`)
        }
        await save()
      }
    } catch (error) {
      report.pages.push({ file, status: 'error', error: String(error), warnings: messages })
      console.error(`${file}：${error}`)
    } finally {
      inputBytes = undefined
      await context.close()
      await save()
    }
  }
  const errors = report.pages.filter(row => row.status === 'error').length
  const compared = report.pages.filter(row => row.status === 'ok').length
  console.log(`报告：${path.join(output, 'index.html')}；已比较 ${compared} 页，失败 ${errors} 项`)
  process.exitCode = errors || !compared ? 2 : options.failScore !== undefined
    && report.pages.some(row => (row.score ?? 0) > options.failScore!) ? 1 : 0
} finally {
  await browser?.close()
  await server.close()
}

import type { Region, DiffOptions } from './metrics'
import { levelLabels, type DifferenceLevel } from './regions'

export interface PageResult {
  file: string
  page?: number
  status: 'ok' | 'skipped' | 'error'
  score?: number
  algorithm?: string
  affectedPercent?: number
  ssim?: number
  width?: number
  height?: number
  regions?: Region[]
  images?: { reference: string; actual: string; annotated: string }
  warnings?: string[]
  error?: string
  metadata?: unknown
}

export interface VisualReport {
  version: 1
  generatedAt: string
  environment: { platform: string; browser: string; mode: string }
  options: DiffOptions & { timeout: number; settle: number; maxPages: number; failScore?: number }
  pages: PageResult[]
}

const escape = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!)

function regionTable(row: PageResult, minor: boolean) {
  const regions = (row.regions ?? []).map((region, index) => ({ ...region, index }))
    .filter(region => (region.level === 'minor') === minor)
  if (!regions.length) return ''
  const table = `<table><tr><th>编号</th><th>级别</th><th>x, y</th><th>宽 × 高</th><th>受影响像素</th><th>密度</th><th>差异像素平均残差 / 100</th></tr>
${regions.map(region => `<tr><td>#${region.index + 1}</td><td>${levelLabels[region.level] ?? '未分级'}</td><td>${region.x}, ${region.y}</td><td>${region.width} × ${region.height}</td><td>${region.affectedPixels}</td><td>${region.density === undefined ? '—' : `${(region.density * 100).toFixed(1)}%`}</td><td>${region.severity.toFixed(2)}</td></tr>`).join('')}</table>`
  return minor ? `<details class="minor-regions"><summary>${regions.length} 个细微区域（默认不画框，点击查看坐标）</summary>${table}</details>` : table
}

function pageLevel(row: PageResult): DifferenceLevel {
  return row.regions?.some(region => region.level === 'major') ? 'major'
    : row.regions?.some(region => region.level === 'review') ? 'review' : 'minor'
}

export function htmlReport(report: VisualReport, previews: ReadonlyMap<string, string> = new Map()) {
  const rows = [...report.pages].sort((a, b) => (b.score ?? -1) - (a.score ?? -1))
  const completed = rows.filter(row => row.status === 'ok')
  const average = completed.reduce((sum, row) => sum + row.score!, 0) / Math.max(1, completed.length)
  return `<!doctype html><html lang="zh-CN"><meta charset="UTF-8"><title>WebEN 渲染差异报告</title>
<style>
body{font:15px system-ui;margin:24px;background:#f3f5f7;color:#202632}h1{font-size:25px}
article{background:white;padding:18px;margin:20px 0;border-radius:10px}summary{cursor:pointer;font-weight:600}
.images{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.images img{width:100%;border:1px solid #ddd}
figure{margin:14px 0}a{color:#1263bc}label{margin-right:20px}p{line-height:1.7}li{margin:6px 0}
table{border-collapse:collapse}td,th{padding:6px 12px;border:1px solid #ddd}button{padding:6px 12px}
@media(max-width:900px){.images{grid-template-columns:1fr}}.warning{color:#8b4300}
dialog{max-width:96vw;max-height:96vh;padding:12px;border:0;border-radius:8px}dialog::backdrop{background:#000b}
dialog img{display:block;max-width:90vw;max-height:85vh;object-fit:contain}dialog button{float:right;margin-bottom:8px}
</style><h1>WebEN 与 ENBX 内嵌官方预览的渲染差异</h1>
<p>成功 ${completed.length} 页；跳过 ${rows.filter(row => row.status === 'skipped').length} 项；失败 ${rows.filter(row => row.status === 'error').length} 项。
平均差异分数 ${average.toFixed(2)} / 100。按差异从大到小排序。<a href="report.json">完整 JSON</a></p>
<p>差异分数越高越值得检查，不是兼容性百分比。受影响面积按模糊后、容忍邻域偏移的颜色残差统计；SSIM 单独衡量局部亮度结构。
热图只突出需要复核的像素连通域。区域最小像素数与分级只影响标注，不修改分数或面积。</p>
<p>比较全部保存元素的编辑静态态，关闭活动及媒体自动播放；动画、视频、Flash、互动内容和旧预览可能与官方快照状态不同。
字体取决于运行机器，报告无法证明字体已完整安装。截图不稳定、加载失败会记录提示。</p>
<p>${escape(report.generatedAt)} · ${escape(report.environment.platform)} · ${escape(report.environment.browser)} ·
阈值 ${report.options.tolerance} · 位置容差 ${report.options.shift}px</p>
<label>最低差异分数 <input id="minimum" type="number" min="0" max="100" value="0" step="0.1"></label>
<label><input id="problems" type="checkbox">只看失败或跳过</label>
<label><input id="focus" type="checkbox">只看重点差异页</label>
<button id="expand" type="button">全部展开</button> <button id="collapse" type="button">全部收起</button>
<p>标注 v2：按实际差异像素连通域定位，不再按 16×16 块合并。橙框为“建议检查”，红框为“明显差异”；细微差异只记录坐标，默认不染色、不画框。
分级是用于复核的启发式，不是错误判定。原始分数和受影响面积保留，不通过降低分数掩盖差异。</p>
<p>点击页面标题展开三图对照，点击图片放大。HTML 已内嵌预览图片；原始无损 PNG 保存在旁边的子目录中。</p>
${rows.map((row, rowIndex) => `<article data-score="${row.score ?? -1}" data-status="${row.status}" data-level="${pageLevel(row)}"><details ${rowIndex === 0 || row.status !== 'ok' ? 'open' : ''}>
<summary>${escape(row.file)}${row.page ? ` · 第 ${row.page} 页` : ''} · ${row.status === 'ok'
    ? `${row.algorithm === 'perceptual-v2' ? levelLabels[pageLevel(row)] : '旧版未分级'} · 差异 ${row.score!.toFixed(2)} / 100 · 面积 ${row.affectedPercent!.toFixed(2)}% · SSIM ${row.ssim!.toFixed(4)}`
    : escape(row.status)}</summary>
${row.error ? `<p class="warning">${escape(row.error)}</p>` : ''}
${row.warnings?.length ? `<ul class="warning">${row.warnings.map(warning => `<li>${escape(warning)}</li>`).join('')}</ul>` : ''}
${row.images ? `<div class="images">${[['官方预览', row.images.reference], ['WebEN 渲染', row.images.actual], ['差异标注', row.images.annotated]].map(([title, image]) =>
    `<figure><figcaption>${title} · <a href="${escape(image)}" target="_blank" rel="noopener">原始 PNG</a></figcaption><a data-enlarge href="${escape(image)}"><img loading="lazy" alt="${title}" src="${escape(previews.get(image) ?? image)}"></a><p class="warning" data-image-error hidden>图片加载失败，请用浏览器打开报告；若查看原始 PNG，请保留 HTML 旁边的图片目录。</p></figure>`).join('')}</div>` : ''}
${row.regions?.length ? `<p>${row.width} × ${row.height} 图像坐标，${row.regions.filter(region => region.level !== 'minor').length} 个重点区域，${row.regions.filter(region => region.level === 'minor').length} 个细微区域。</p>${regionTable(row, false)}${regionTable(row, true)}` : '<p>没有达到最小面积的差异区域。</p>'}
</details></article>`).join('')}
<dialog id="image-viewer"><button id="close-image" type="button">关闭</button><img alt="放大预览"></dialog>
<script>
function filter(){document.querySelectorAll('article').forEach(row=>{row.hidden=document.getElementById('problems').checked
?row.dataset.status==='ok':row.dataset.status==='ok'&&(Number(row.dataset.score)<Number(document.getElementById('minimum').value)
||document.getElementById('focus').checked&&row.dataset.level==='minor')})}
document.getElementById('minimum').addEventListener('input',filter);document.getElementById('problems').addEventListener('change',filter);document.getElementById('focus').addEventListener('change',filter);
document.getElementById('expand').addEventListener('click',()=>document.querySelectorAll('article:not([hidden]) > details').forEach(item=>item.open=true));
document.getElementById('collapse').addEventListener('click',()=>document.querySelectorAll('article > details').forEach(item=>item.open=false));
const viewer=document.getElementById('image-viewer');
document.querySelectorAll('[data-enlarge]').forEach(link=>link.addEventListener('click',event=>{
event.preventDefault();const source=link.querySelector('img');viewer.querySelector('img').src=source.src;viewer.querySelector('img').alt=source.alt;viewer.showModal();}));
document.getElementById('close-image').addEventListener('click',()=>viewer.close());
document.querySelectorAll('.images img').forEach(image=>{const fail=()=>image.closest('figure').querySelector('[data-image-error]').hidden=false;
image.addEventListener('error',fail);if(image.complete&&!image.naturalWidth)fail();});
</script></html>`
}

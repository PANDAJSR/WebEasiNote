import { createCanvas, loadImage } from '@napi-rs/canvas'
import { findRegions, type Region } from './regions'
export type { Region } from './regions'

export interface DiffOptions {
  tolerance: number
  shift: number
  tileSize: number
  minRegionPixels: number
}

export const defaults: DiffOptions = { tolerance: 0.06, shift: 1, tileSize: 16, minRegionPixels: 24 }
export interface DiffResult {
  algorithm: 'perceptual-v2'
  score: number
  affectedPercent: number
  ssim: number
  regions: Region[]
  heat: Float32Array
  annotationMask: Uint8Array
}

/** 透明图统一铺白底；只允许相同比例的图像在调用端规范到同一尺寸。 */
export async function decodeImage(bytes: Buffer, width?: number, height?: number) {
  const image = await loadImage(bytes)
  const canvas = createCanvas(width ?? image.width, height ?? image.height)
  const context = canvas.getContext('2d')
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return { width: canvas.width, height: canvas.height,
    pixels: context.getImageData(0, 0, canvas.width, canvas.height).data }
}

// 可分离的 [1, 2, 1] 模糊，抑制子像素字体与抗锯齿边缘，不消除真实布局偏移。
function smooth(pixels: Uint8ClampedArray, width: number, height: number) {
  const temp = new Float32Array(width * height * 3)
  const result = new Float32Array(temp.length)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) for (let c = 0; c < 3; c++) {
    const index = y * width + x
    temp[index * 3 + c] = (pixels[(y * width + Math.max(0, x - 1)) * 4 + c]
      + 2 * pixels[index * 4 + c] + pixels[(y * width + Math.min(width - 1, x + 1)) * 4 + c]) / 1020
  }
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) for (let c = 0; c < 3; c++) {
    const index = (y * width + x) * 3 + c
    result[index] = (temp[(Math.max(0, y - 1) * width + x) * 3 + c]
      + 2 * temp[index] + temp[(Math.min(height - 1, y + 1) * width + x) * 3 + c]) / 4
  }
  return result
}

function colorDistance(a: Float32Array, i: number, b: Float32Array, j: number) {
  // 对三个通道等权，保留等亮度但不同颜色的差异。
  return Math.hypot(a[i] - b[j], a[i + 1] - b[j + 1], a[i + 2] - b[j + 2]) / Math.sqrt(3)
}

function localDistance(a: Float32Array, b: Float32Array, x: number, y: number,
  width: number, height: number, radius: number) {
  const i = (y * width + x) * 3
  let best = colorDistance(a, i, b, i)
  if (best < 0.002) return best
  for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
    const xx = x + dx, yy = y + dy
    if (xx >= 0 && xx < width && yy >= 0 && yy < height) {
      best = Math.min(best, colorDistance(a, i, b, (yy * width + xx) * 3))
    }
  }
  return best
}

/** 分块亮度 SSIM + 双向邻域颜色距离；不做会掩盖布局错误的全局配准。 */
export function compareImages(reference: Uint8ClampedArray, actual: Uint8ClampedArray,
  width: number, height: number, options: Partial<DiffOptions> = {}): DiffResult {
  const config = { ...defaults, ...options }
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1
    || reference.length !== width * height * 4 || actual.length !== reference.length) throw new Error('图像尺寸不一致')
  if (!(config.tolerance > 0 && config.tolerance <= 1) || !Number.isInteger(config.shift)
    || config.shift < 0 || config.shift > 4 || !Number.isInteger(config.tileSize) || config.tileSize < 4
    || !Number.isInteger(config.minRegionPixels) || config.minRegionPixels < 1) throw new Error('无效的视觉比较参数')
  const a = smooth(reference, width, height), b = smooth(actual, width, height)
  const heat = new Float32Array(width * height)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    heat[y * width + x] = Math.max(localDistance(a, b, x, y, width, height, config.shift),
      localDistance(b, a, x, y, width, height, config.shift))
  }
  const columns = Math.ceil(width / config.tileSize), rows = Math.ceil(height / config.tileSize)
  let totalLoss = 0, totalResidual = 0, affected = 0, totalSsim = 0
  for (let ty = 0; ty < rows; ty++) for (let tx = 0; tx < columns; tx++) {
    let sa = 0, sb = 0, aa = 0, bb = 0, ab = 0, residual = 0, changed = 0, count = 0
    for (let y = ty * config.tileSize; y < Math.min(height, (ty + 1) * config.tileSize); y++) {
      for (let x = tx * config.tileSize; x < Math.min(width, (tx + 1) * config.tileSize); x++) {
        const i = y * width + x, j = i * 3
        const la = 0.2126 * a[j] + 0.7152 * a[j + 1] + 0.0722 * a[j + 2]
        const lb = 0.2126 * b[j] + 0.7152 * b[j + 1] + 0.0722 * b[j + 2]
        sa += la; sb += lb; aa += la * la; bb += lb * lb; ab += la * lb
        residual += heat[i]
        if (heat[i] > config.tolerance) changed++
        count++
      }
    }
    const ma = sa / count, mb = sb / count
    const ssim = Math.max(-1, Math.min(1, ((2 * ma * mb + 0.0001) * (2 * (ab / count - ma * mb) + 0.0009))
      / ((ma * ma + mb * mb + 0.0001) * (Math.max(0, aa / count - ma * ma)
        + Math.max(0, bb / count - mb * mb) + 0.0009))))
    // 邻域颜色已匹配时抑制 SSIM 对轻微偏移的惩罚；SSIM 原值仍单独报告。
    const loss = (1 - ssim) / 2 * Math.min(1, residual / count / 0.02)
    totalLoss += loss * count; totalResidual += residual; totalSsim += ssim * count; affected += changed
  }
  const { regions, annotationMask } = findRegions(heat, width, height, config.tolerance, config.minRegionPixels)
  return { algorithm: 'perceptual-v2', score: 100 * (0.6 * totalResidual + 0.4 * totalLoss) / (width * height),
    affectedPercent: 100 * affected / (width * height), ssim: totalSsim / (width * height),
    regions, heat, annotationMask }
}

export async function drawAnnotations(actual: Buffer, width: number, height: number, result: DiffResult) {
  const canvas = createCanvas(width, height), context = canvas.getContext('2d')
  context.drawImage(await loadImage(actual), 0, 0, width, height)
  const overlay = context.createImageData(width, height)
  for (let i = 0; i < result.heat.length; i++) {
    overlay.data[i * 4] = 255
    overlay.data[i * 4 + 1] = result.annotationMask[i] === 2 ? 145 : 23
    overlay.data[i * 4 + 3] = result.annotationMask[i] ? Math.round(Math.min(0.55, result.heat[i]) * 255) : 0
  }
  const heatCanvas = createCanvas(width, height)
  heatCanvas.getContext('2d').putImageData(overlay, 0, 0)
  context.drawImage(heatCanvas, 0, 0)
  context.strokeStyle = '#ff1744'; context.lineWidth = 2; context.font = 'bold 14px sans-serif'
  result.regions.forEach((region, index) => {
    if (region.level === 'minor') return
    context.strokeStyle = region.level === 'major' ? '#ff1744' : '#e89000'
    context.strokeRect(region.x + 1, region.y + 1, Math.max(1, region.width - 2), Math.max(1, region.height - 2))
    const y = Math.max(16, region.y)
    context.fillStyle = region.level === 'major' ? '#b00020' : '#925900'; context.fillRect(region.x, y - 16, 48, 17)
    context.fillStyle = '#fff'; context.fillText(`#${index + 1}`, region.x + 3, y - 3)
  })
  return canvas.toBuffer('image/png')
}

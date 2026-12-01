export type DifferenceLevel = 'minor' | 'review' | 'major'
export const levelLabels: Record<DifferenceLevel, string> = {
  minor: '细微差异', review: '建议检查', major: '明显差异'
}
export interface Region {
  x: number
  y: number
  width: number
  height: number
  affectedPixels: number
  /** 仅统计连通域内超阈值像素，不再被整块正常背景稀释。 */
  severity: number
  density: number
  strongPixels: number
  supportedPixels: number
  level: DifferenceLevel
}

// 仅合并已达到复核级别、相距不超过 6px 的真实连通域（如同一行缺字）。
// 细微边缘不参与，避免再次通过弱噪声把大块正常画面圈进去。
function mergeNearby(regions: Region[]) {
  const minor = regions.filter(region => region.level === 'minor')
  const focused = regions.filter(region => region.level !== 'minor')
  const parents = focused.map((_region, index) => index)
  const root = (index: number): number => {
    while (parents[index] !== index) { parents[index] = parents[parents[index]]; index = parents[index] }
    return index
  }
  for (let i = 0; i < focused.length; i++) for (let j = 0; j < i; j++) {
    const a = focused[i], b = focused[j]
    const dx = Math.max(a.x - b.x - b.width, b.x - a.x - a.width, 0)
    const dy = Math.max(a.y - b.y - b.height, b.y - a.y - a.height, 0)
    if (dx <= 6 && dy <= 6) parents[root(i)] = root(j)
  }
  const groups = new Map<number, Region>()
  focused.forEach((region, index) => {
    const key = root(index), group = groups.get(key)
    if (!group) { groups.set(key, { ...region }); return }
    const right = Math.max(group.x + group.width, region.x + region.width)
    const bottom = Math.max(group.y + group.height, region.y + region.height)
    group.x = Math.min(group.x, region.x); group.y = Math.min(group.y, region.y)
    group.width = right - group.x; group.height = bottom - group.y
    group.severity = (group.severity * group.affectedPixels + region.severity * region.affectedPixels)
      / (group.affectedPixels + region.affectedPixels)
    group.affectedPixels += region.affectedPixels
    group.strongPixels += region.strongPixels; group.supportedPixels += region.supportedPixels
    group.density = group.affectedPixels / (group.width * group.height)
    if (region.level === 'major') group.level = 'major'
  })
  return [...minor, ...groups.values()].sort((a, b) => b.affectedPixels - a.affectedPixels)
}

/** 真正的像素级 8 邻接连通域；不让 16px 块把分散的边缘噪声串成巨框。 */
export function findRegions(heat: Float32Array, width: number, height: number, tolerance: number, minimum: number) {
  const visited = new Uint8Array(heat.length), annotationMask = new Uint8Array(heat.length)
  const queue = new Int32Array(heat.length), regions: Region[] = []
  const strongThreshold = Math.max(0.18, tolerance * 3)
  for (let seed = 0; seed < heat.length; seed++) {
    if (visited[seed] || heat[seed] <= tolerance) continue
    let size = 1, sum = 0, strong = 0, supported = 0
    let left = width, top = height, right = 0, bottom = 0
    queue[0] = seed; visited[seed] = 1
    for (let cursor = 0; cursor < size; cursor++) {
      const index = queue[cursor], x = index % width, y = Math.floor(index / width)
      sum += heat[index]
      left = Math.min(left, x); right = Math.max(right, x)
      top = Math.min(top, y); bottom = Math.max(bottom, y)
      if (heat[index] >= strongThreshold) strong++
      let strongNeighbors = 0
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy, next = yy * width + xx
        if (xx < 0 || xx >= width || yy < 0 || yy >= height) continue
        if (heat[next] >= strongThreshold) strongNeighbors++
        if (!visited[next] && heat[next] > tolerance) { visited[next] = 1; queue[size++] = next }
      }
      // 需要局部支持，不能仅凭单个高对比边缘像素升级为问题。
      if (heat[index] >= strongThreshold && strongNeighbors >= 5) supported++
    }
    if (size < minimum) continue
    const density = size / ((right - left + 1) * (bottom - top + 1)), mean = sum / size
    const coherent = Math.min(right - left + 1, bottom - top + 1) >= 5
      && density >= 0.35 && size >= 128 && mean >= Math.max(0.08, tolerance * 1.25)
    const hasCore = supported >= 8 && strong / size >= 0.12 && mean >= Math.max(0.12, tolerance * 1.5)
    const level: DifferenceLevel = hasCore && size >= 256 && mean >= 0.25 && density >= 0.15
      ? 'major' : coherent || hasCore ? 'review' : 'minor'
    regions.push({ x: left, y: top, width: right - left + 1, height: bottom - top + 1,
      affectedPixels: size, severity: mean * 100, density, strongPixels: strong, supportedPixels: supported, level })
    if (level !== 'minor') for (let i = 0; i < size; i++) annotationMask[queue[i]] = level === 'major' ? 3 : 2
  }
  return { regions: mergeNearby(regions), annotationMask }
}

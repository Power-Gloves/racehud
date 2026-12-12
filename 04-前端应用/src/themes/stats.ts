import type { Sample } from '../types'
type Corner = { timestamp: number; maxSpeed: number; minSpeed: number }
const cache = new WeakMap<Sample[], { track: Sample[]; top: number; corners: Corner[] }>()
/** 轨迹、最高速度、刹车及出弯事件只从原始采样派生，与播放顺序无关。 */
export function stats(samples: Sample[]) {
  const cached = cache.get(samples)
  if (cached) return cached
  const counts = new Map<number,number>()
  const corners: Corner[] = []
  let top = 0, braking = false, corner: Corner | undefined
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i], prev = samples[i-1]
    if (s.lapNum && s.lapNum > 0) counts.set(s.lapNum, (counts.get(s.lapNum) ?? 0) + 1)
    top = Math.max(top, s.speed)
    if (!prev || prev.t >= s.t) continue
    const rate = 1000 * (s.speed - prev.speed) / (s.t - prev.t)
    const turning = Math.abs(s.gLat) > .8
    if (rate < -8) braking = true
    if (braking && turning && !corner) {
      let peak = s.speed
      for (let j = i-1; j >= 0 && s.t - samples[j].t < 2000; j--) peak = Math.max(peak, samples[j].speed)
      corner = { timestamp: s.t, maxSpeed: peak, minSpeed: s.speed }
    }
    if (corner) corner.minSpeed = Math.min(corner.minSpeed, s.speed)
    if (rate > 3 && !turning) {
      if (corner && s.t - corner.timestamp > 1000 && corner.maxSpeed - corner.minSpeed > 15)
        corners.push({ ...corner, timestamp: s.t })
      corner = undefined
      braking = false
    }
  }
  // 末段缺少下一次冲线，避免选中回场线路作为整圈轨迹。
  const last = samples[samples.length - 1]?.lapNum
  if (last != null && counts.size > 1) counts.delete(last)
  const median = [...counts.values()].sort((a,b) => a-b)[Math.floor(counts.size / 2)]
  const lap = [...counts].find(([,n]) => n === median)?.[0]
  const track = median > 10 ? samples.filter(s => s.lapNum === lap) : samples
  const result = { track, top: top >= 1 ? top : 120, corners }
  cache.set(samples, result)
  return result
}

export function cornerAt(samples: Sample[], t: number) {
  const { corners } = stats(samples)
  let lo = 0, hi = corners.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (corners[mid].timestamp <= t) lo = mid + 1
    else hi = mid
  }
  return corners[lo - 1]
}

// 极简和 DSK 共用同一条投影路径。每个素材仅保留各地图尺寸的一份几何数据。
type Projection = { path: Path2D; proj: (lat: number, lng: number) => [number, number] }
const projections = new WeakMap<Sample[], Map<string, Projection>>()
export function trackProjection(track: Sample[], x: number, y: number, width: number, height: number) {
  const key = [x, y, width, height].join('/')
  const layouts = projections.get(track) ?? new Map<string, Projection>()
  const entry = layouts.get(key)
  if (entry) return entry
  let south = Infinity, north = -Infinity, west = Infinity, east = -Infinity
  for (const p of track) {
    south = Math.min(south, p.lat)
    north = Math.max(north, p.lat)
    east = Math.max(east, p.lng)
    west = Math.min(west, p.lng)
  }
  const cos = Math.cos((north + south) * Math.PI / 360)
  const scale = Math.min(width / ((east - west) * cos || 1e-9), height / (north - south || 1e-9))
  const proj = (lat: number, lng: number): [number, number] => [
    x + width / 2 + (lng - (west + east) / 2) * cos * scale,
    y + height / 2 + ((north + south) / 2 - lat) * scale,
  ]
  const path = new Path2D()
  const step = Math.max(1, Math.floor(track.length / 200))
  path.moveTo(...proj(track[0].lat,track[0].lng))
  for (let i = step; i < track.length; i += step) path.lineTo(...proj(track[i].lat,track[i].lng))
  path.closePath()
  const result = { proj, path }
  layouts.set(key, result)
  projections.set(track, layouts)
  return result
}

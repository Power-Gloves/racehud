import type { Sample } from '../types'
import type { ComparableLap } from '../telemetry/lapCompare'
import { localFrame, valid, type Fix, type Point } from './coordinates'
import { gapMs } from './position'
import { compileTrack } from './matcher'
import { smoothSections } from './geometry'
import { identify } from './catalog'
import { fitVenue, uniform, type Alignment } from './shapeFit'
import models from './mycarting.json'
import type { Layout } from './sessions'

// 只向工作线程传入等距采样的局部坐标，不传文件、经纬度或视频。
function solve(laps: Point[][]) {
  if (typeof Worker === 'undefined') return Promise.resolve(fitVenue(laps))
  return new Promise<Alignment | undefined>(resolve => {
    let worker: Worker | undefined
    const finish = (fit?: Alignment) => {
      clearTimeout(timer)
      worker?.terminate()
      resolve(fit)
    }
    const timer = setTimeout(() => finish(), 8000)
    try {
      worker = new Worker(new URL('./shape.worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = e => finish(e.data)
      worker.onerror = () => finish(fitVenue(laps))
      worker.postMessage(laps)
    } catch {
      finish(fitVenue(laps))
    }
  })
}

export function closedLoop(item: ComparableLap) {
  const a = item.samples
  if (!item.lap.lapNum || a.length < 30 || !valid(a[0]) || Math.abs(a[0].lat) > 89.99) return false
  const f = localFrame(a[0])
  const end = f.project(a[a.length - 1])
  if (Math.hypot(end.x, end.y) > 20) return false
  for (let i = 1; i < a.length; i++) {
    const dt = a[i].t - a[i - 1].t
    if (!valid(a[i]) || !(dt > 0 && dt <= gapMs)) return false
  }
  return true
}

function compile(fit: Alignment, origin: Fix, starts: Point[]) {
  const model = models.find(m => m.id === fit.id)!
  const f = localFrame(origin), c = Math.cos(fit.angle), s = Math.sin(fit.angle)
  const sections = model.route.map(([x, , y, left, right]) =>
    fit.reverse ? { x, y, left: right, right: left } : { x, y, left, right })
  if (fit.reverse) sections.push(...sections.splice(1).reverse())
  const road = smoothSections(sections, Math.ceil(model.length / .5))
  // 模型的巡览起点没有地理标定。小地图和导出红线沿用本次日志的过线位置。
  const median = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)]
  const x = median(starts.map(p => c * p.x - s * p.y)) + fit.x
  const y = median(starts.map(p => s * p.x + c * p.y)) + fit.y
  const distance = (p: Point) => (p.x - x) ** 2 + (p.y - y) ** 2
  const gate = road.reduce((j, p, i) => distance(p) < distance(road[j]) ? i : j, 0)
  return compileTrack({
    id: model.id, name: model.name, source: 'model', version: '1',
    direction: fit.reverse ? 'reverse' : 'forward', layout: model.id === 'chengdu67' ? 'A' : 'main',
    sections: road.slice(gate).concat(road.slice(0, gate)),
    preferNearestEdge: true,
    frame: {
      origin,
      project(fix) {
        const p = f.project(fix)
        return { x: c * p.x - s * p.y + fit.x, y: s * p.x + c * p.y + fit.y }
      },
    },
  })
}

async function estimate(items: ComparableLap[]) {
  const loops = items.filter(closedLoop)
  if (!loops.length) return
  const { lat, lng } = loops[0].samples[0]
  const f = localFrame({ lat, lng })
  const candidates: Point[][] = []
  // 按全场均匀取圈，跳过双圈、维修区和明显不符合模型里程的记录。
  const count = Math.min(12, loops.length)
  for (let i = 0; i < count; i++) {
    const item = loops[Math.round(i * (loops.length - 1) / Math.max(1, count - 1))]
    const path = item.samples.map(f.project)
    let length = 0
    for (let j = 1; j < path.length; j++)
      length += Math.hypot(path[j].x - path[j - 1].x, path[j].y - path[j - 1].y)
    if (models.some(m => Math.abs(length / m.length - 1) < .16)) candidates.push(uniform(path))
  }
  if (!candidates.length) return
  const fit = await solve(candidates)
  return fit && compile(fit, { lat, lng }, candidates.map(l => l[0]))
}

// 仅本次导入复用。另一位车手使用参考车的坐标系，不另行贴线。
const sessions = new WeakMap<Sample[], Promise<Layout | undefined>>()
export function autoLayout(samples: Sample[], items: ComparableLap[]) {
  if (!items.length) return Promise.resolve(undefined)
  let pending = sessions.get(samples)
  if (!pending) {
    pending = estimate(items).catch(() => undefined)
    sessions.set(samples, pending)
    // 重新选取片段或计时线后允许再次尝试。
    void pending.then(layout => { if (!layout) sessions.delete(samples) })
  }
  return pending
}

export function knownLayout(items: ComparableLap[], layouts: Layout[]) {
  const best = items.find(i => i.lap.isBest) ?? items[0]
  if (best) {
    const known = identify(best.samples, layouts)
    if (known) return known
  }
  for (const item of items.slice(0, 3)) {
    if (item === best) continue
    const known = identify(item.samples, layouts)
    if (known) return known
  }
}

import type { Sample } from '../types'
import { analysisAt, buildLapAnalysis, type LapAnalysis } from '../telemetry/lapAnalysis'
import type { ComparableLap } from '../telemetry/lapCompare'
import { interpolateSampleAt } from '../telemetry/laps'
import { catalog, identify } from './catalog'
import { localFrame } from './coordinates'
import { stored } from './library'
import { progress, sameGate, type Progress } from './comparison'
import { gapMs, locate } from './position'
import { device, zero, type Layout } from './sessions'
import { measure, sectors, splitCourse, type Sector } from './sectors'

type Pair = readonly [ComparableLap, ComparableLap]
type Axis = Pick<Progress, 'timeAt' | 'length'>
const sampleAt = (item: ComparableLap, sec: number) =>
  interpolateSampleAt(item.samples, item.lap.startT + sec * 1000)!

function rows(pair: Pair, parts: Sector[], axes: Axis[]) {
  return parts.map(s => {
    const a = measure({ item: pair[0], axis: axes[0] }, s)
    const b = measure({ item: pair[1], axis: axes[1] }, s)
    return { s, a, b, delta: b.time - a.time, start: axes[0].timeAt(s.start), end: axes[0].timeAt(s.end) }
  })
}

// 使用与三维复盘相同的赛道断面，保留视频圈的实际过线时间和图表的 A 圈里程。
function matched(pair: Pair, samples: Sample[], layout: Layout, base: LapAnalysis) {
  const driver = { ...zero, samples, name: 'GPS', id: 'primary', duration: 0 }
  const [a, b] = pair.map(item => {
    const { points } = locate(item.samples, layout.track.frame, device(driver, layout, item.lap))
    return progress(item.lap, layout.length, points, layout.match(points))
  })
  if (!a || !b || !sameGate(a, b)) return
  const parts = sectors(layout, a.origin)
  // 分段边界也作为同步节点，点击某一段时两段视频准确落在各自的入口。
  const distances = new Set(parts.map(s => s.start))
  for (const p of base.points) distances.add(a.distanceAt(p.timeA))
  distances.add(layout.length)
  const points = [...distances].sort((x, y) => x - y).map(m => {
    const timeA = a.timeAt(m), timeB = b.timeAt(m)
    const first = sampleAt(pair[0], timeA), second = sampleAt(pair[1], timeB)
    const distance = first.distance - pair[0].samples[0].distance
    return { distance, timeA, timeB, delta: timeB - timeA, speedA: first.speed, speedB: second.speed,
      separation: Math.hypot((first.lat - second.lat) * 111195,
        (first.lng - second.lng) * 111195 * Math.cos(first.lat * Math.PI / 180)) }
  })
  return { analysis: { ...base, points }, rows: rows(pair, parts, [a, b]), source: layout.track.name }
}

export function videoSectors(pair: Pair, samples: Sample[], library = [...catalog, ...stored().map(x => x.layout)]) {
  const analysis = buildLapAnalysis(...pair)
  const skip = (reason: string) => ({ analysis, rows: [], source: reason })
  if (analysis.alignment !== 'position') return skip('轨迹匹配不足，无法可靠分段')
  if (pair.some(l => l.samples.some((s, i) => i && s.t - l.samples[i - 1].t > gapMs)))
    return skip('GPS 有中断，无法可靠分段')
  const [a, b] = pair.map(l => identify(l.samples, library))
  if (a && b && a !== b) return skip('两圈的赛道布局不同')
  if (a && a === b) {
    const result = matched(pair, samples, a, analysis)
    if (result) return result
  }
  // 未收录的场地只从 A 圈走线估计弯道，两圈仍共用同一套边界和原视频同步曲线。
  const length = analysis.lengthA
  if (length < 50 || length > 30000 || Math.abs(pair[0].samples[0].lat) > 89.99)
    return skip('轨迹超出分段范围')
  const { project } = localFrame(pair[0].samples[0])
  const axes = (['timeA', 'timeB'] as const).map(key => ({
    length, timeAt: (m: number) => analysisAt(analysis, m)![key],
  }))
  const parts = splitCourse(length, m => project(sampleAt(pair[0], axes[0].timeAt(m))))
  return { analysis, rows: rows(pair, parts, axes), source: 'GPS 估算' }
}

export type VideoSector = ReturnType<typeof rows>[number]

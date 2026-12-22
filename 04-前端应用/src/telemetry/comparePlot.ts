import { analysisAt, type AnalysisPoint, type LapAnalysis } from './lapAnalysis'
import type { VideoSector } from '../tracks/videoSectors'

export type Axis = 'distance' | 'timeA'
export function scaleLimits(values: number[], delta: boolean) {
  let lo = delta ? 0 : values[0] ?? 0, hi = lo
  for (const v of values) { lo = Math.min(lo, v); hi = Math.max(hi, v) }
  const span = Math.max(delta ? .1 : 10, hi - lo)
  const step = delta ? 10 ** Math.floor(Math.log10(span)) / 2 : 5
  const pad = Math.max((span - hi + lo) / 2, span * .04)
  const min = delta && lo === 0 && hi > 0 ? 0 : Math.floor((lo - pad) / step) * step
  const max = delta && hi === 0 && lo < 0 ? 0 : Math.ceil((hi + pad) / step) * step
  return { min: delta ? min : Math.max(0, min), max }
}

export function plotSections(analysis: LapAnalysis, rows: VideoSector[], axis: Axis, trackDistance = false) {
  if (axis === 'distance' && trackDistance) return rows.map(row => ({ row, from: row.s.start, to: row.s.end }))
  const at = (time: number) => axis === 'timeA' ? time : analysisAt(analysis, time, 'timeA')!.distance
  return rows.map(row => ({ row, from: at(row.start), to: at(row.end) }))
}

export function plotRange(center: number, width: number, length: number): [number, number] {
  const span = Math.min(length, Math.max(width, length / 64))
  const start = Math.max(0, Math.min(length - span, center - span / 2))
  return [start, start + span]
}

export function plotWindow(analysis: LapAnalysis, axis: Axis, from: number, to: number): AnalysisPoint[] {
  if (!analysis.points.length) return []
  return [analysisAt(analysis, from, axis)!, ...analysis.points.filter(p => p[axis] > from && p[axis] < to),
    analysisAt(analysis, to, axis)!]
}

export function signed(value: number, digits: number) {
  const rounded = Number(value.toFixed(digits))
  return (rounded > 0 ? '+' : '') + rounded.toFixed(digits)
}

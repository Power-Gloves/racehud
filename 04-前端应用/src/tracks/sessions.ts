import type { Sample, LapInfo } from '../types'
import { getComparableLaps, type ComparableLap } from '../telemetry/lapCompare'
import { deriveLaps } from '../telemetry/laps'
import { identify, defaultDevice, catalog } from './catalog'
import { locate } from './position'
import { sessionTranslation } from '../mailang/chiyuanCalibration'
import { prepareReplay } from '../mailang/replay'
import type { Look } from '../mailang/Appearance'
import { progress, sameGate, type Progress } from './comparison'

export type Layout = (typeof catalog)[number]
export type Driver = {
  id: string
  name: string
  relativeTime?: boolean
  samples: Sample[]
  src?: string
  duration: number
  videoShift: number
  x: number
  y: number
  clock: number
  drift: number
}
export const zero = { videoShift: 0, x: 0, y: 0, clock: 0, drift: 0 }
export const device = (d: Driver, layout?: Layout, lap?: LapInfo) => ({
  ...defaultDevice,
  vehicleId: d.id,
  deviceId: d.id,
  translation: (layout && !d.x && !d.y
    ? sessionTranslation(d.samples, layout, lap)
    : undefined) ?? { x: d.x, y: d.y },
})
export const eventMs = (d: Driver, t: number) =>
  t + d.clock * 1000 + ((t - d.samples[0].t) * d.drift) / 1e6

// 外部设备可能使用另一条计时线，按参考圈的同向过线时刻重新分段。禁止跨断采插值。
export function splitGate(d: Driver, layout: Layout, gate: number) {
  const { points } = locate(d.samples, layout.track.frame, device(d, layout))
  const hits = layout.match(points)
  const offset = (s: number) =>
    s - gate - layout.length * Math.round((s - gate) / layout.length)
  const laps: LapInfo[] = []
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i],
      u = hits[i - 1],
      v = hits[i]
    if (
      !u ||
      !v ||
      u.status === 'ambiguous' ||
      v.status === 'ambiguous' ||
      a.segment !== b.segment
    )
      continue
    const x = offset(u.s),
      y = offset(v.s)
    if (
      (x >= 0 && !(i === 1 && Math.abs(x) < 0.001)) ||
      y < 0 ||
      y <= x ||
      y - x > Math.max(6, (b.t - a.t) * 0.055)
    )
      continue
    const t = a.t - ((b.t - a.t) * x) / (y - x)
    const prev = laps[laps.length - 1]
    if (prev) {
      if (t - prev.startT < (layout.length / 55) * 1000) continue
      prev.endT = t
      prev.lapTime = (t - prev.startT) / 1000
    }
    laps.push({
      lapNum: laps.length + 1,
      startT: t,
      endT: t,
      lapTime: 0,
      isBest: false,
      isCurrent: false,
    })
  }
  if (laps.length > 1)
    laps
      .slice(0, -1)
      .reduce((a, b) => (a.lapTime <= b.lapTime ? a : b)).isBest = true
  return laps
}
export function lapItems(d: Driver, laps: LapInfo[]) {
  return getComparableLaps(
    d.samples,
    laps,
    d.src ? d.duration : Number.MAX_SAFE_INTEGER,
    d.samples[0].t,
    d.videoShift * 1000,
    0,
  )
}
export function driverLaps(d: Driver, layout: Layout, gate?: number) {
  const native = lapItems(d, deriveLaps(d.samples).laps)
  if (native.length && !d.x && !d.y) {
    if (gate == null) return native
    const s = prepareReplay(
      native[0].samples,
      layout,
      undefined,
      device(d, layout),
    ).matches[0]?.s
    if (
      s != null &&
      Math.min(Math.abs(s - gate), layout.length - Math.abs(s - gate)) < 0.3
    )
      return native
  }
  return lapItems(d, splitGate(d, layout, gate ?? 0))
}
export function makeRun(
  item: ComparableLap,
  layout: Layout,
  mode: Look['smoothing'],
  driver: Driver,
) {
  const selected = device(driver, layout, item.lap)
  const r = prepareReplay(item.samples, layout, undefined, selected)
  const axis = progress(item.lap, layout.length, r.points, r.matches)
  if (!axis) return
  // 连续比赛共用场次平移，避免逐圈校正使车辆过线瞬移。
  const base = device(driver, layout)
  const separate =
    !!selected.translation.at ||
    selected.translation.x !== base.translation.x ||
    selected.translation.y !== base.translation.y
  const continuous = separate
    ? prepareReplay(item.samples, layout, undefined, base)
    : undefined
  return {
    driver,
    item,
    axis,
    path: r.path(mode),
    racePath: continuous?.path(mode),
    raceAxis:
      continuous &&
      progress(item.lap, layout.length, continuous.points, continuous.matches),
  }
}
export type Run = NonNullable<ReturnType<typeof makeRun>>
export function validRuns(
  items: ComparableLap[],
  layout: Layout,
  mode: Look['smoothing'],
  driver: Driver,
  ref?: Progress,
) {
  const runs: Run[] = []
  for (const item of items) {
    if (
      identify(item.samples, [layout], device(driver, layout, item.lap)) !==
      layout
    )
      continue
    const r = makeRun(item, layout, mode, driver)
    if (r && (!ref || sameGate(ref, r.axis))) runs.push(r)
  }
  return runs
}
export function best(runs: Run[]) {
  return runs.reduce((a, b) => (a.axis.duration <= b.axis.duration ? a : b))
}
export function gpsOnly(
  samples: Sample[],
  library = catalog,
  useTrackGate = false,
) {
  if (samples.length < 2) return []
  const d: Driver = { ...zero, name: 'GPS', id: 'base', samples, duration: 0 }
  const native = lapItems(d, deriveLaps(samples).laps)
  // 设备或手动计时线优先。仅替换因录制起点不同而漂移的自动估计线。
  const known = native.length ? identify(native[0].samples, library) : undefined
  if (!useTrackGate && known) return native
  const layout = known ?? identify(samples, library)
  const laps = layout ? lapItems(d, splitGate(d, layout, 0)) : native
  if (laps.length) return laps
  // 记录未覆盖两次过线时，仍可按原始时间查看，不能冒充完整圈。
  const startT = samples[0].t,
    endT = samples[samples.length - 1].t
  if (endT <= startT) return []
  return [
    {
      lap: {
        startT,
        endT,
        lapNum: 0,
        lapTime: (endT - startT) / 1000,
        isBest: false,
        isCurrent: false,
      },
      samples,
      videoStartSec: 0,
      videoEndSec: (endT - startT) / 1000,
    },
  ]
}

import type { LapInfo, Sample } from '../types'
import { interpolateSampleAt } from './laps'
import { gpsToVideo } from './time'

export interface ComparableLap {
  lap: LapInfo
  samples: Sample[]
  videoStartSec: number
  videoEndSec: number
}

/** 对比只接受有下一次冲线证据、完整 GPS 覆盖及完整视频覆盖的圈。 */
export function getComparableLaps(
  samples: Sample[], laps: LapInfo[], videoDuration: number,
  dataStartT: number, dataOffsetMs: number, videoOffsetMs: number,
): ComparableLap[] {
  if (samples.length < 2 || !Number.isFinite(videoDuration) || videoDuration <= 0) return []
  return laps.flatMap((lap, index) => {
    if (index === laps.length - 1 || lap.lapNum <= 0 || lap.endT <= lap.startT ||
      lap.startT < samples[0].t || lap.endT > samples[samples.length - 1].t) return []
    const videoStartSec = gpsToVideo(lap.startT, dataStartT, dataOffsetMs, videoOffsetMs)
    const videoEndSec = gpsToVideo(lap.endT, dataStartT, dataOffsetMs, videoOffsetMs)
    if (videoStartSec < 0 || videoEndSec > videoDuration || videoEndSec <= videoStartSec) return []
    const first = lowerBound(samples, lap.startT)
    const last = lowerBound(samples, lap.endT)
    const start = interpolateSampleAt(samples, lap.startT)
    const end = interpolateSampleAt(samples, lap.endT)
    if (!start || !end) return []
    const points = [start, ...samples.slice(first, last).filter(s => s.t > lap.startT && s.t < lap.endT), end]
    return [{ lap, samples: points, videoStartSec, videoEndSec }]
  })
}

function lowerBound(samples: Sample[], t: number) {
  let lo = 0, hi = samples.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (samples[mid].t < t) lo = mid + 1
    else hi = mid
  }
  return lo
}

export function compareTimeAt(lap: ComparableLap, elapsedSec: number) {
  return Math.min(lap.videoEndSec, lap.videoStartSec + Math.max(0, elapsedSec))
}

// 冲线帧属于下一圈。片头、残圈不强行映射到已完成的圈。
export function replayEntry(laps: ComparableLap[], videoSec?: number) {
  if (videoSec == null) return
  const item = laps.find(l => l.videoStartSec <= videoSec && videoSec < l.videoEndSec)
  if (item) return { item, elapsed: videoSec - item.videoStartSec }
}

// 连播进度只计入可回放圈，保留每圈独立的视频起点，跳过未覆盖的间隙。
export function replayTimeline(items: ComparableLap[]) {
  let total = 0
  const starts = items.map(({ lap }) => {
    const start = total
    total += lap.lapTime
    return start
  })
  function at(seconds: number) {
    if (!items.length) return
    const time = Math.max(0, Math.min(seconds, total))
    let index = starts.length - 1
    while (index > 0 && starts[index] > time) index--
    const elapsed = time === total ? items[index].lap.lapTime : time - starts[index]
    return { index, elapsed }
  }
  return { starts, total, at }
}

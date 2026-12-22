import type { ParsedVbo } from '../types'
import { autoDetectLaps, detectGate } from './autoLap'
import { deriveLaps } from './laps'
import { hasFinish } from './session'

/** 已应用的设置沿用工作台圈号；拖动时只读取过线时刻，不给整场采样重新标圈。 */
export function previewGate(raw: ParsedVbo, position: number | null, file: boolean,
  current?: ReturnType<typeof prepareTelemetry>) {
  const prepared = current ?? (position === null && !file ? prepareTelemetry(raw, null) : null)
  if (prepared) {
    const { samples } = prepared.data
    const { laps } = deriveLaps(samples)
    const times = laps.filter(l => l.lapNum > 0 && l.startT >= samples[0].t).map(l => l.startT)
    return { ...prepared, times, laps: laps.filter(lap => hasFinish(laps, lap, samples[0].t)) }
  }
  const info = detectGate(raw.samples, { trackPosition: position, fileLine: file ? raw.meta.fileLine : undefined })
  const laps = info.crossings.slice(1).map((endT, i) => {
    const startT = info.crossings[i]
    return { lapNum: i + 1, startT, endT, lapTime: (endT - startT) / 1000, isCurrent: false, isBest: false }
  })
  if (laps.length) laps.reduce((a, b) => b.lapTime < a.lapTime ? b : a).isBest = true
  return { ...info, times: info.crossings, crossings: info.crossings.length, useDevice: false, laps }
}

/** 在与视频重叠的区间内，优先跟随播放头附近的那一次过线。 */
export function nearestCrossing(times: number[], current: number, start: number, end: number) {
  let nearest: number | undefined
  for (const t of times) {
    if (t < start || t > end) continue
    if (nearest == null || Math.abs(t - current) < Math.abs(nearest - current)) nearest = t
  }
  return nearest
}

/** 所有来源共用分圈入口，保留原始设备数据，允许恢复。 */
export function prepareTelemetry(raw: ParsedVbo, position: number | null, useFileLine = false) {
  const samples = raw.samples.map(s => ({ ...s, lapNum: undefined, lapTimeInLap: undefined, bestCompare: undefined }))
  const nativeLaps = raw.samples.some(s => s.lapNum != null && s.lapNum > 0)
  // 设备模式下用首次圈号变化附近的位置显示原始起跑线。
  const useDevice = nativeLaps && position === null && !(useFileLine && raw.meta.fileLine)
  const first = raw.samples[0]
  const startsOnLine = (first?.lapNum ?? 0) > 0 && first?.lapTimeInLap === 0
  let transition = -1, deviceCrossings = startsOnLine ? 1 : 0
  if (useDevice) {
    for (let i = 1; i < raw.samples.length; i++) {
      if (raw.samples[i].lapNum === raw.samples[i - 1].lapNum) continue
      if (transition === -1) transition = i
      deviceCrossings++
    }
  }
  const info = autoDetectLaps(samples, {
    trackPosition: position,
    fileLine: useFileLine ? raw.meta.fileLine : undefined,
    referenceIndex: transition > 0 ? transition : undefined,
  })
  return {
    data: useDevice ? raw : { ...raw, samples, meta: { ...raw.meta, deltaSource: 'gps' as const } },
    refIndex: info.refIndex,
    useDevice,
    crossings: useDevice ? deviceCrossings : info.crossings.length,
    finishLine: samples.length >= 50 ? info.finishLine : null,
    lapCount: useDevice ? Math.max(0, deviceCrossings - 1) : info.lapCount,
  }
}

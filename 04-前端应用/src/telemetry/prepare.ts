import type { ParsedVbo } from '../types'
import { autoDetectLaps } from './autoLap'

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

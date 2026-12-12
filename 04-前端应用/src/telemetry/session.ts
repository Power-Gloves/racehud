import type { ParsedVbo, LapInfo } from '../types'
import { deriveLaps, interpolateSampleAt } from './laps'
import { getComparableLaps } from './lapCompare'
import { analysisAt, buildLapAnalysis, type LapAnalysis } from './lapAnalysis'

/** 同一会话的预览、导出和时间轴共用圈边界。仅计算播放经过的圈。 */
export function createSession(data: ParsedVbo) {
  const { samples, meta } = data
  const { laps, bestLap } = deriveLaps(samples)
  const complete = getComparableLaps(samples, laps, Number.MAX_VALUE, meta.startTime, 0, 0)
  const reference = complete.find(l => l.lap.isBest)
  const analyses = new Map<number, LapAnalysis>()
  function at(t: number) {
    const active = laps.find((l, i) => l.startT <= t && (t < l.endT || (i === laps.length - 1 && t === l.endT)))
    const currentLap = active ? { ...active, isCurrent: true } : null
    const marked = currentLap ? laps.map(l => l === active ? currentLap : l) : laps
    const raw = t >= samples[0]?.t && t <= samples[samples.length - 1]?.t ? interpolateSampleAt(samples, t) : null
    const current = raw ? { ...raw, lapNum: active?.lapNum, lapTimeInLap: active ? t - active.startT : undefined } : null
    let deltaSource = ''
    if (current && meta.deltaSource === 'gps') {
      current.bestCompare = undefined
      const target = active && complete.find(l => l.lap === active)
      if (target && reference) {
        if (target === reference) current.bestCompare = 0
        else {
          let analysis = analyses.get(target.lap.lapNum)
          if (!analysis) {
            analysis = buildLapAnalysis(reference, target)
            analyses.set(target.lap.lapNum, analysis)
          }
          current.bestCompare = analysisAt(analysis, (t - target.lap.startT) / 1000, 'timeB')?.delta
          if (analysis.alignment === 'progress') deltaSource = '距离比例估算'
        }
        if (current.bestCompare != null) deltaSource = 'Δ 参考 L' + reference.lap.lapNum + (deltaSource ? ' · ' + deltaSource : ' · GPS')
      }
    } else if (current && raw) {
      // 设备采样可能稍晚于真实冲线，不能把上一圈的差值画在新圈上。
      if (!active || raw.lapNum !== active.lapNum) current.bestCompare = undefined
      if (current.bestCompare != null) deltaSource = 'Δ 设备数据'
    }
    return { current, currentLap, bestLap, laps: marked, deltaSource }
  }
  return { at, laps, bestLap }
}
export function lapClock(seconds: number, digits = 2) {
  if (!Number.isFinite(seconds) || seconds < 0) return '--:--'
  const base = 10 ** digits
  const ticks = Math.round(seconds * base)
  return Math.floor(ticks / (60 * base)) + ':' + ((ticks % (60 * base)) / base).toFixed(digits).padStart(3 + digits, '0')
}

export function hasFinish(laps: LapInfo[], lap: LapInfo, start: number) {
  return lap.startT >= start && lap.lapNum > 0 && lap.lapTime > 0 && lap !== laps[laps.length - 1]
}

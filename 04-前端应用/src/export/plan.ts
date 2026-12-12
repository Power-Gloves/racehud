import type { ExportSettings } from '../components/SettingsPanel'
import type { LapInfo } from '../types'
import { gpsToVideo, validateRange } from '../telemetry/time'
import { hasFinish } from '../telemetry/session'

export function exportPlan(s: ExportSettings, laps: LapInfo[], duration: number, gpsStart: number, dataOffset: number, videoOffset: number) {
  let begin = 0, end = duration, partial = false
  if (s.exportMode === 'custom') {
    begin = s.customStart ?? 0
    end = s.customEnd ?? duration
  } else if (s.exportMode === 'lap') {
    const lap = laps.find(l => l.lapNum === s.selectedLap)
    if (!lap) throw new Error('请选择要导出的圈')
    begin = gpsToVideo(lap.startT, gpsStart, dataOffset, videoOffset)
    end = gpsToVideo(lap.endT, gpsStart, dataOffset, videoOffset)
    validateRange(begin, end, duration)
    partial = begin < 0 || end > duration || !hasFinish(laps, lap, gpsStart)
    begin -= Math.max(0, s.bufferBefore)
    end += Math.max(0, s.bufferAfter)
  }
  const range = validateRange(begin, end, duration)
  const widths = { '720p': 1280, '1080p': 1920, '2k': 2560, '4k': 3840 }
  const outputWidth = widths[s.resolution]
  const name = s.exportMode === 'lap' ? 'lap' + s.selectedLap + (partial ? '_partial_' : '_') :
    s.exportMode === 'custom' ? range.startSec.toFixed(1) + '-' + range.endSec.toFixed(1) + 's_' : ''
  return { ...range, partial, name, outputWidth, outputHeight: outputWidth * 9 / 16 }
}

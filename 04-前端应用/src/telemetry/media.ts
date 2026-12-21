import type { ParsedVbo } from '../types'
import type { VideoTelemetry } from './types'

export const mediaTypes = '.mp4,.mov,video/*,.dlap,.vbo'

export function isGpsPair(files: File[]) {
  return files.length === 2 && files.every(f => /\.(dlap|vbo)$/i.test(f.name))
}

export function selectMedia(
  files: File[],
): { video?: File; log?: File } | { error: string } {
  const logs = files.filter((f) => /\.(dlap|vbo)$/i.test(f.name))
  const videos = files.filter(
    (f) =>
      !logs.includes(f) &&
      (f.type.startsWith('video/') || /\.(mp4|mov)$/i.test(f.name)),
  )
  if (!files.length || logs.length + videos.length !== files.length)
    return { error: '请选择 MP4、MOV 视频或 DLAP、VBO 日志' }
  if (logs.length > 1 || videos.length > 1)
    return { error: '每次最多选择一段视频和一份 GPS 日志' }
  return { video: videos[0], log: logs[0] }
}

export function embeddedGps(vt: VideoTelemetry | null): ParsedVbo | undefined {
  if (!vt?.hasGps || !vt.samples || vt.samples.length < 2) return
  const samples = vt.samples
  const startTime = samples[0].t,
    endTime = samples[samples.length - 1].t
  const duration = endTime - startTime
  if (
    !(duration > 0) ||
    !Number.isFinite(duration) ||
    !samples.some(
      (s) =>
        (s.lat !== 0 || s.lng !== 0) &&
        Math.abs(s.lat) <= 90 &&
        Math.abs(s.lng) <= 180,
    )
  )
    return
  return {
    samples,
    meta: {
      startTime,
      endTime,
      duration,
      model: vt.model,
      source: vt.device,
      ...(vt.device === 'dji' ? { relativeTime: true, videoOrigin: 0 } : {}),
      columns: ['lat', 'lng', 'speed', 'altitude', 'heading'],
      sampleRate: Math.round(
        ((samples.length - 1) * 1000) / duration,
      ),
      count: samples.length,
    },
  }
}

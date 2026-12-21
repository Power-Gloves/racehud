import type { ParsedVbo, Sample } from '../types'
import { deriveLaps, interpolateSampleAt } from './laps'
import { parseTopLevelBoxes, readBytes } from './mp4'
import { matchesVideoFixes } from './vbo'

// MP4 top-level uuid, fixed big-endian v1 layout. No video bytes are copied.
// Header: size/type, UUID, version, relative clock, GPS delta, reserved,
// sample rate, GPS time at video zero (ms), clip duration (ms).
const id = new Uint8Array([
  0x97, 0x44, 0x92, 0x2b, 0x66, 0xae, 0x44, 0xb6, 0xa3, 0x14, 0xa5, 0x61, 0x0e,
  0x94, 0x8e, 0x91,
])
const fields = [
  't',
  'lat',
  'lng',
  'speed',
  'heading',
  'altitude',
  'sats',
  'acceleration',
  'gLong',
  'gLat',
  'distance',
  'lapNum',
  'lapTimeInLap',
  'bestTime',
  'lastCompare',
  'bestCompare',
  'accuracy',
  'brake',
  'accRaw',
  'distanceRaw',
] as const
const header = 48,
  stride = fields.length * 8,
  maxCount = 500000
const invalid = () => new Error('RaceHUD 定位数据损坏，请使用原始日志')

export function packGps(data: ParsedVbo, origin: number, end: number) {
  const { samples, meta } = data
  const first = Math.max(origin, samples[0]?.t)
  const last = Math.min(end, samples[samples.length - 1]?.t)
  if (!(last > first))
    throw Error('所选片段没有 GPS 覆盖，请检查对齐或关闭嵌入 GPS')
  const laps = deriveLaps(samples).laps
  function edge(t: number): Sample {
    const s = interpolateSampleAt(samples, t)!
    // A crossing may fall between two fixes. Keep the exact gate at a cut.
    const tail = laps[laps.length - 1]
    const lap =
      laps.find((l) => l.startT <= t && t < l.endT) ??
      (t === tail?.endT ? tail : undefined)
    return lap ? { ...s, lapNum: lap.lapNum, lapTimeInLap: t - lap.startT } : s
  }
  const clipped = [
    edge(first),
    ...samples.filter((s) => s.t > first && s.t < last),
    edge(last),
  ]
  if (clipped.length > maxCount)
    throw Error('GPS 数据过长，请分段导出或关闭嵌入 GPS')
  const bytes = new Uint8Array(header + clipped.length * stride)
  const view = new DataView(bytes.buffer)
  view.setUint32(0, bytes.length)
  bytes.set([117, 117, 105, 100], 4)
  bytes.set(id, 8)
  bytes[24] = 1
  bytes[25] = Number(!!meta.relativeTime)
  bytes[26] = Number(meta.deltaSource === 'gps')
  view.setFloat32(28, meta.sampleRate)
  view.setFloat64(32, origin)
  view.setFloat64(40, end - origin)
  let pos = header
  for (const sample of clipped)
    for (const key of fields) {
      view.setFloat64(pos, sample[key] ?? NaN)
      pos += 8
    }
  return bytes
}

export function unpackGps(bytes: Uint8Array): ParsedVbo {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
  const count = (bytes.length - header) / stride
  if (
    !Number.isInteger(count) ||
    count < 2 ||
    count > maxCount ||
    bytes[24] !== 1 ||
    view.getUint32(0) !== bytes.length ||
    !id.every((n, i) => bytes[i + 8] === n)
  )
    throw invalid()
  const origin = view.getFloat64(32),
    duration = view.getFloat64(40),
    sampleRate = view.getFloat32(28)
  if (
    !Number.isFinite(origin) ||
    !Number.isFinite(duration) ||
    duration <= 0 ||
    !Number.isFinite(sampleRate)
  )
    throw invalid()
  const samples: Sample[] = []
  const required = fields.indexOf('lapNum')
  let pos = header
  for (let i = 0; i < count; i++) {
    const s = {} as Sample
    for (let column = 0; column < fields.length; column++) {
      const key = fields[column]
      const v = view.getFloat64(pos)
      pos += 8
      if (Number.isNaN(v) && column >= required) continue
      if (!Number.isFinite(v)) throw invalid()
      s[key] = v
    }
    if (
      s.t < origin ||
      s.t > origin + duration + 0.001 ||
      s.t < (samples[i - 1]?.t ?? -Infinity) ||
      Math.abs(s.lat) > 90 ||
      Math.abs(s.lng) > 180 ||
      Math.abs(s.heading) > 360 ||
      Math.abs(s.t) > 8.64e15
    )
      throw invalid()
    samples.push(s)
  }
  const startTime = samples[0].t,
    endTime = samples[count - 1].t
  if (endTime <= startTime) throw invalid()
  return {
    samples,
    meta: {
      source: 'racehud',
      model: 'RaceHUD',
      relativeTime: !!bytes[25],
      deltaSource: bytes[26] ? 'gps' : 'device',
      videoOrigin: origin,
      startTime,
      endTime,
      duration: endTime - startTime,
      sampleRate,
      count,
      columns: [...fields],
    },
  }
}

export async function readGps(file: File) {
  for (const b of await parseTopLevelBoxes(file)) {
    if (b.type !== 'uuid' || b.headerSize !== 8 || b.size < 24) continue
    const key = await readBytes(file, b.offset + 8, 16)
    if (!id.every((n, i) => key[i] === n)) continue
    if (b.size > header + maxCount * stride || b.offset + b.size > file.size)
      throw invalid()
    return unpackGps(await readBytes(file, b.offset, b.size))
  }
}

// Require a matching clock AND matching fixes, including for relative-time logs.
export function savedLag(embedded: ParsedVbo, external: Sample[]) {
  const { samples, meta } = embedded
  if (meta.videoOrigin == null || external.length < 2) throw invalid()
  if (matchesVideoFixes(samples, external)) return (external[0].t - meta.videoOrigin) / 1000
  for (let i = 0; i < 9; i++) {
    const s = samples[Math.round(((samples.length - 1) * i) / 8)]
    const other = interpolateSampleAt(external, s.t)!
    if (
      Math.abs(other.t - s.t) > 1 ||
      Math.abs(other.lat - s.lat) > 1e-7 ||
      Math.abs(other.lng - s.lng) > 1e-7 ||
      Math.abs(other.speed - s.speed) > 0.01
    )
      throw Error('外置日志与视频内嵌 GPS 不匹配，已保留原偏移')
  }
  return (external[0].t - meta.videoOrigin) / 1000
}

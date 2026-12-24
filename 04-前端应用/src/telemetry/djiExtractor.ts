/**
 * DJI 视频内嵌遥测提取器（前端，File.slice 按需读取）
 *
 * 已验证运动数据：Action 4 原片（ac203）、Action 5 Pro LRF（ac204）
 *   - moov 在文件尾部
 *   - djmd track（handler=meta, format=djmd）逐帧一条 protobuf
 *   - 字段路径（逆向所得）：
 *       root.f3.f1.f2  = 微秒时间戳
 *       root.f3.f2.f9  = 姿态四元数 [w,x,y,z]
 *       root.f3.f2.f10 = 加速度向量 [x,y,z]（单位 g）★对齐用
 *
 * 新机型需要用样本核对字段，不能仅凭 djmd 轨道判定。
 */
import {
  readBytes, parseTopLevelBoxes, parseTracks, type SampleTable,
} from './mp4'
import { parsePb, pbChild, pbVarint, type PbNode } from './protobuf'
import type { VideoTelemetry, VideoTelemetryExtractor } from './types'
import { RemoteGps } from './djiGps'

// 按字段号读取，兼容乱序、新增字段和 protobuf 省略的零分量。
function vector(nodes: PbNode[] | null, first: number, length: number): number[] | null {
  if (!nodes) return null
  const values = new Array<number>(length).fill(0)
  for (const node of nodes) {
    const index = node.field - first
    if (index < 0 || index >= length) continue
    if (node.float == null || !Number.isFinite(node.float)) return null
    values[index] = node.float
  }
  return Math.hypot(...values) > 0 ? values : null
}

// 探测和完整提取共用同一套校验。型号、固件版本和 .proto 名称只用于展示。
class DjiFrames {
  private gps = new RemoteGps()
  private origin?: number
  private lastTs?: number
  private lastIndex = 0
  private t: number[] = []
  private mag: number[] = []

  add(sample: Uint8Array, index: number) {
    const root = parsePb(sample, 0, sample.length)
    const frame = pbChild(root, 3) ?? root
    const ts = pbVarint(pbChild(frame, 1), 2)
    if (ts == null || !Number.isSafeInteger(ts) || ts < 0) return
    // djmd 按帧记录。忽略倒退、重复和异常大跳变，避免重采样时把坏时间戳当成长视频。
    if (this.lastTs != null && (ts <= this.lastTs || ts - this.lastTs > (index - this.lastIndex) * 10e6)) return
    this.origin ??= ts
    this.lastTs = ts
    this.lastIndex = index
    this.gps.add(frame, ts)

    const motion = pbChild(frame, 2)
    const q = vector(pbChild(motion, 9), 1, 4)
    const acc = vector(pbChild(motion, 10), 2, 3)
    if (!q || !acc || Math.abs(Math.hypot(...q) - 1) > 0.1) return
    this.t.push((ts - this.origin) / 1e6)
    this.mag.push(bodyAccelToWorldHorizontal(acc, q))
  }

  hasTelemetry() {
    return this.t.length >= 2 || !!this.gps.finish()
  }

  finish(model: string): VideoTelemetry {
    const { t, mag } = this
    const samples = this.gps.finish()
    const rate = t.length > 1 ? (t.length - 1) / (t[t.length - 1] - t[0]) : 0
    return {
      device: 'dji',
      model,
      accel: { t, mag, rate, source: 'dji' },
      hasGps: !!samples,
      samples,
      durationSec: ((this.lastTs ?? 0) - (this.origin ?? 0)) / 1e6,
      sampleCount: samples?.length ?? mag.length,
    }
  }
}

export class DjiExtractor implements VideoTelemetryExtractor {
  private tracks = new WeakMap<File, SampleTable>()

  private async track(file: File): Promise<SampleTable> {
    const cached = this.tracks.get(file)
    if (cached) return cached
    const moov = (await parseTopLevelBoxes(file)).find(b => b.type === 'moov')
    if (!moov || moov.offset + moov.size > file.size) throw new Error('DJI: 未找到完整 moov box')
    const buf = await readBytes(file, moov.offset, moov.size)
    const track = parseTracks(buf, moov.headerSize, buf.length).find(t => t.format === 'djmd' && t.offsets.length)
    if (!track) throw new Error('DJI: 未找到 djmd 遥测 track')
    this.tracks.set(file, track)
    return track
  }

  async probe(file: File): Promise<boolean> {
    try {
      const { offsets, sizes } = await this.track(file)
      const last = offsets.length - 1
      // 首帧可能只有设备信息，分散抽样也能覆盖延迟定位和局部缺帧。
      const indices = new Set([0, 1, 2, Math.floor(last / 4), Math.floor(last / 2), Math.floor(last * 3 / 4), last - 1, last])
      const frames = new DjiFrames()
      for (const i of [...indices].sort((a, b) => a - b)) {
        if (!sizes[i] || offsets[i] + sizes[i] > file.size) continue
        frames.add(await readBytes(file, offsets[i], sizes[i]), i)
      }
      return frames.hasTelemetry()
    } catch {
      return false
    }
  }

  async extract(file: File, onProgress?: (r: number) => void): Promise<VideoTelemetry> {
    const { offsets, sizes } = await this.track(file)
    const frames = new DjiFrames()
    const decoder = new TextDecoder('latin1')
    let model: string | undefined
    // djmd 穿插在 GB 级视频中，按滑动窗口读取，避免整段载入。
    const WIN = 8 * 1024 * 1024
    let winStart = -1
    let winBuf: Uint8Array = new Uint8Array(0)
    for (let i = 0; i < offsets.length; i++) {
      const o = offsets[i], len = sizes[i]
      if (!len || o + len > file.size) continue
      if (winStart < 0 || o < winStart || o + len > winStart + winBuf.length) {
        winStart = o
        winBuf = await readBytes(file, o, Math.max(WIN, len))
      }
      const sample = winBuf.subarray(o - winStart, o - winStart + len)
      if (!model && i < 8) {
        model = decoder.decode(sample.subarray(0, 4096)).match(/\bDJI [A-Za-z][A-Za-z0-9 ._+-]{1,47}/i)?.[0].trim()
      }
      frames.add(sample, i)
      if (onProgress && (i & 1023) === 0) onProgress(i / offsets.length)
    }
    onProgress?.(1)
    return frames.finish(model ?? 'DJI')
  }
}

/**
 * 用姿态四元数把机体坐标系加速度旋转到世界坐标系，
 * 取水平面（xy）运动加速度模长。
 *
 * 原理：DJI f2.f10 是机体系加速度（含重力，且相机姿态随卡丁车颠簸/转向变化），
 *   直接取模长会被重力 + 姿态变化主导，淹没真实运动特征。
 *   旋转到世界系后，重力固定在 z 轴，水平面 xy 分量就是车辆真实运动加速度。
 *
 * @param acc 机体加速度 [ax, ay, az]
 * @param q   姿态四元数 [w, x, y, z]
 */
function bodyAccelToWorldHorizontal(acc: number[], q: number[]): number {
  const [w, x, y, z] = q
  const [ax, ay, az] = acc
  // v' = R(q) · v，R 为四元数旋转矩阵
  const wax = (1 - 2 * (y * y + z * z)) * ax + 2 * (x * y - w * z) * ay + 2 * (x * z + w * y) * az
  const way = 2 * (x * y + w * z) * ax + (1 - 2 * (x * x + z * z)) * ay + 2 * (y * z - w * x) * az
  // 水平面模长（已隐式去掉主要在 z 轴的重力）
  return Math.hypot(wax, way)
}

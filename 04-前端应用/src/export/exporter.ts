/**
 * 视频 + HUD 导出引擎
 *
 * 流程：
 *   1. mediabunny.Input 解码原视频每一帧
 *   2. 在 OffscreenCanvas 上画：视频帧 + theme.drawHud(同一份预览代码)
 *   3. mediabunny.Output 把 canvas 帧 H.264 编码 → MP4
 *   4. 浏览器下载
 *
 * 关键：HUD 渲染复用主题的 drawHud(canvas, frame)，预览即导出。
 */
import {
  Input, Output, BlobSource,
  ALL_FORMATS, Mp4OutputFormat,
  CanvasSource, AudioSampleSource, AudioSample,
  QUALITY_HIGH, canEncodeAudio,
  VideoSampleSink, AudioBufferSink,
} from 'mediabunny'
import { videoToGps, validateRange } from '../telemetry/time'
import { packGps } from '../telemetry/racehudGps'
import { createSession } from '../telemetry/session'
import type { Theme } from '../themes'
import type { Sample, VboMeta } from '../types'
import { videoLayout, HUD_W, HUD_H } from '../themes/layout'
import { renderHud } from '../themes/render'
import { loadHudFonts } from '../themes/fonts'
import type { StartLightsCue } from '../themes/startLights'
import { createDiskOutput, releaseExport } from './storage'
export { releaseExport } from './storage'

export interface ExportRange {
  /** 起点（视频内秒数） */
  startSec: number
  /** 终点（视频内秒数） */
  endSec: number
  /** 输出文件名 */
  filename: string
}

export interface ExportOptions {
  embedGps?: boolean
  rotation?: number
  onPhase?: (phase: string) => void
  destination?: FileSystemFileHandle
  videoFile: File
  /** 视频时间到 GPS 数据时间的换算：gpsT = data.meta.startTime + (videoSec - videoBaseSec) * 1000 */
  videoOffsetMs: number
  dataOffsetMs: number
  data: { meta: VboMeta; samples: Sample[] }
  finishLine?: { a: { lat: number; lng: number }; b: { lat: number; lng: number } }
  unit?: 'kph' | 'mph'

  theme: Theme
  startLights?: StartLightsCue
  range: ExportRange

  /** 输出分辨率（不传则用原视频分辨率） */
  outputWidth?: number
  outputHeight?: number

  /** 进度回调 0~1 */
  onProgress?: (ratio: number) => void
  /** 取消信号 */
  signal?: AbortSignal
}

/** 启动一次导出。成功后返回已写入磁盘的文件。 */
export async function exportVideo(opts: ExportOptions): Promise<Blob> {
  await loadHudFonts()
  const { videoFile, theme, onProgress, signal } = opts
  if (signal?.aborted) throw new Error('用户取消导出')

  // 1. 打开输入视频
  const input = new Input({
    source: new BlobSource(videoFile),
    formats: ALL_FORMATS,
  })
  try {
    const videoTrack = await input.getPrimaryVideoTrack()
    if (!videoTrack) throw new Error('视频没有视频轨')
    const range = validateRange(opts.range.startSec, opts.range.endSec, await input.computeDuration())
    const gpsTime = (sec:number) => videoToGps(sec,opts.data.meta.startTime,opts.dataOffsetMs,opts.videoOffsetMs)
    const gps = opts.embedGps === false ? undefined : packGps(opts.data,gpsTime(range.startSec),gpsTime(range.endSec))
    const audioTrack = await input.getPrimaryAudioTrack()

    // 输出尺寸
    const W = opts.outputWidth ?? (await videoTrack.getDisplayWidth())
    const H = opts.outputHeight ?? (await videoTrack.getDisplayHeight())

    const rotation = opts.rotation ?? 0
    const session = createSession(opts.data)
    const sourceW = await videoTrack.getDisplayWidth()
    const sourceH = await videoTrack.getDisplayHeight()
    const { drawW, drawH } = videoLayout(W, H, rotation, sourceW, sourceH)

    // 准备输出画布（目标分辨率）
    let outputCanvas: OffscreenCanvas | HTMLCanvasElement
    try {
      outputCanvas = new OffscreenCanvas(W, H)
    } catch {
      outputCanvas = document.createElement('canvas')
      outputCanvas.width = W
      outputCanvas.height = H
    }
    const outputCtx = outputCanvas.getContext('2d') as
      | OffscreenCanvasRenderingContext2D
      | CanvasRenderingContext2D
      | null
    if (!outputCtx) throw new Error('无法创建输出 canvas 2d 上下文')

    // 3. 准备 mediabunny 输出
    const disk = await createDiskOutput(opts.destination)
    const output = new Output({
      format: new Mp4OutputFormat({ fastStart: false }),
      target: disk.target,
    })
    try {
      const videoSource = new CanvasSource(outputCanvas as HTMLCanvasElement, {
        codec: 'avc',
        bitrate: QUALITY_HIGH,
      })
      output.addVideoTrack(videoSource)

      // 音频直接转码（保留原音轨）
      let audioSource: AudioSampleSource | null = null
      if (audioTrack) {
        const audioConfig = { numberOfChannels: await audioTrack.getNumberOfChannels(), sampleRate: await audioTrack.getSampleRate(), bitrate: 128_000 }
        const codec = await canEncodeAudio('aac', audioConfig) ? 'aac' : await canEncodeAudio('opus', audioConfig) ? 'opus' : null
        if (!codec) throw new Error('当前浏览器无法编码音频，请更换支持 AAC 或 Opus 的浏览器')
        audioSource = new AudioSampleSource({
          codec,
          bitrate: 128_000,
        })
        output.addAudioTrack(audioSource)
      }

      await output.start()

      // 4. 视频帧循环
      const totalSec = range.endSec - range.startSec
      let lastProgress = 0
      let frameCount = 0

      // 保持视频解码器连续工作，避免每隔五秒重新定位并解码前一个关键帧。
      // Chromium on Windows can stall when passing hardware-decoded AVC
      // surfaces through canvas to a concurrent encoder. Scope this hint
      // to the private export track. Keep the output encoder automatic.
      if (typeof VideoDecoder !== 'undefined' && /Windows/.test(navigator.userAgent) && /Chrome\//.test(navigator.userAgent)
          && await videoTrack.getCodec() === 'avc' && sourceW * sourceH <= 1920 * 1080) {
        const config = await videoTrack.getDecoderConfig()
        if (config) {
          const software = { ...config, hardwareAcceleration: 'prefer-software' as const }
          if (await VideoDecoder.isConfigSupported(software).then(r => r.supported, () => false))
            videoTrack.getDecoderConfig = async () => software
        }
      }
      const videoSink = new VideoSampleSink(videoTrack)
      const audioBufferSink = audioTrack && audioSource ? new AudioBufferSink(audioTrack) : null
      async function writeAudio(windowStart: number, windowEnd: number) {
        if (!audioBufferSink) return
        for await (const wrapped of audioBufferSink.buffers(windowStart, windowEnd)) {
          if (signal?.aborted) throw new Error('用户取消导出')
          const { buffer, timestamp } = wrapped
          const first = Math.max(0, Math.ceil((windowStart - timestamp) * buffer.sampleRate))
          const last = Math.min(buffer.length, Math.ceil((windowEnd - timestamp) * buffer.sampleRate))
          if (last <= first) continue
          const trimmed = new AudioBuffer({ length: last - first, numberOfChannels: buffer.numberOfChannels, sampleRate: buffer.sampleRate })
          for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
            trimmed.copyToChannel(buffer.getChannelData(channel).subarray(first, last), channel)
          }
          for (const sample of AudioSample.fromAudioBuffer(trimmed, Math.max(0, timestamp + first / buffer.sampleRate - range.startSec))) {
            try { await audioSource!.add(sample) } finally { sample.close() }
          }
        }
      }
      let audioStart = range.startSec
      for await (const sample of videoSink.samples(range.startSec, range.endSec)) {
        const frameStart = Math.max(sample.timestamp, range.startSec)
        const frameEnd = Math.min(sample.timestamp + sample.duration, range.endSec)
        try {
          if (signal?.aborted) throw new Error('用户取消导出')
          if (frameEnd <= frameStart) continue
          frameCount++
          outputCtx.fillStyle = '#000'
          outputCtx.fillRect(0, 0, W, H)
          outputCtx.save()
          outputCtx.translate(W / 2, H / 2)
          outputCtx.rotate(rotation * Math.PI / 180)
          // 解码帧直接绘到目标画布，不分配两张额外的 4K 中间画布。
          sample.draw(outputCtx, -drawW / 2, -drawH / 2, drawW, drawH)
          outputCtx.restore()
        } finally {
          sample.close()
        }
        const gpsT = gpsTime(frameStart)
        outputCtx.save()
        outputCtx.scale(W / HUD_W, H / HUD_H)
        renderHud(outputCtx as CanvasRenderingContext2D, theme, {
          width: HUD_W, height: HUD_H, playheadT: gpsT,
          ...session.at(gpsT), samples: opts.data.samples, meta: opts.data.meta,
          finishLine: opts.finishLine, unit: opts.unit, startLights: opts.startLights,
        })
        outputCtx.restore()

        // 使用相对时间戳（从第一帧开始计算，确保从0开始）
        const relativeTimestamp = frameStart - range.startSec
        await videoSource.add(relativeTimestamp, frameEnd - frameStart)

        // 按共同的裁剪起点交替提交两条轨道，避免长时间闲置。
        while (frameEnd >= audioStart + 5) {
          await writeAudio(audioStart, audioStart + 5)
          audioStart += 5
        }
        const progress = (frameStart - range.startSec) / totalSec
        if (progress - lastProgress > 0.005) {
          onProgress?.(Math.max(0, Math.min(1, progress)))
          lastProgress = progress
        }
      }
      if (audioStart < range.endSec) await writeAudio(audioStart, range.endSec)

      if (!frameCount) throw new Error('导出范围内没有可解码的视频帧')

      if (signal?.aborted) throw new Error('用户取消导出')
      opts.onPhase?.('正在封装')
      await output.finalize()
      if (signal?.aborted) throw new Error('用户取消导出')
      opts.onPhase?.('正在写入磁盘')
      const result = await disk.finish(gps,signal)
      onProgress?.(1)
      return result
    } catch (e) {
      if (output.state !== 'finalized') await output.cancel().catch(() => {})
      await disk.remove()
      throw e
    }
  } finally {
    input.dispose()
  }
}

/** 建议浏览器下载 blob 为指定文件名 */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => { URL.revokeObjectURL(url); void releaseExport(blob) }, 60_000)
}

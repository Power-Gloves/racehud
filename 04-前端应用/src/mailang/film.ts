import { CanvasSource, Output, Mp4OutputFormat, QUALITY_HIGH } from 'mediabunny'
import { createDiskOutput } from '../export/storage'
import type { createTrack } from './scene'
import type { Look } from './Appearance'
import type { Run } from '../tracks/sessions'
import { compareAt } from '../tracks/comparison'
import { movieCamera } from './movieCamera'
import { drawTiming } from './movieTiming'
export type Key = { time: number; pose: number[] }
export type Shot = {
  start: number
  end: number
  portrait: boolean
  size: number
  fps: 30 | 60
  style: string
  keys: Key[]
}
export async function film(
  scene: ReturnType<typeof createTrack>,
  pair: Run[],
  looks: Look[],
  distance: boolean,
  ghost: boolean,
  shot: Shot,
  signal: AbortSignal,
  update: (progress: number) => void,
) {
  const { portrait, size, fps, style, keys, start, end } = shot
  const w = portrait ? size : (size * 16) / 9,
    h = portrait ? (size * 16) / 9 : size
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) throw Error('无法创建合成画布')
  const disk = await createDiskOutput()
  let capture: ReturnType<typeof scene.capture> | undefined
  let output: Output | undefined
  try {
    capture = scene.capture(w, h)
    output = new Output({
      format: new Mp4OutputFormat({ fastStart: false }),
      target: disk.target,
    })
    const source = new CanvasSource(canvas, {
      codec: 'avc',
      bitrate: QUALITY_HIGH,
    })
    output.addVideoTrack(source, { frameRate: fps })
    await output.start()
    const duration = end - start,
      count = Math.ceil(duration * fps - 1e-7)
    const cam = style === '跟随 A' ? 0 : style === '跟随 B' ? 1
      : style === '全景' || style === '关键帧' ? 3 : style === '俯视' ? 4 : -1
    const shotAt = cam === -1 ? movieCamera(pair, distance, w / h, style === '自动运镜') : undefined
    scene.view(cam === 3 ? '全景' : cam === 4 ? '俯视' : '跟车')
    for (let i = 0; i < count; i++) {
      if (signal.aborted) throw Error('已取消导出')
      if (!capture.valid()) throw Error('三维画面已中断，请降低分辨率重试')
      const t = start + i / fps
      const { times, delta } = compareAt(
        pair[0].axis,
        pair[1].axis,
        t,
        distance,
      )
      const frames = pair.map(({ item, path }, j) => ({
        samples: item.samples,
        path,
        time: Math.min(item.lap.endT, item.lap.startT + 1000 * times[j]),
        look: looks[j],
        name: j ? 'B' : 'A',
      }))
      scene.multi(frames, cam, ghost, shotAt?.(t))
      if (style === '关键帧') {
        const j = keys.findIndex((k) => k.time >= t)
        const a = keys[j < 0 ? keys.length - 1 : Math.max(0, j - 1)],
          b = j < 0 ? a : keys[j]
        const k = a === b ? 0 : (t - a.time) / (b.time - a.time)
        capture.keyframe(a.pose, b.pose, k * k * (3 - 2 * k))
      }
      ctx.drawImage(capture.canvas, 0, 0, w, h)
      drawTiming(ctx, pair, looks, frames, t, delta, times[0] / pair[0].axis.duration)
      await source.add(i / fps, Math.min(1 / fps, duration - i / fps))
      if (i % 4 === 0) {
        update((i + 1) / count)
        await new Promise((resolve) => setTimeout(resolve, 0))
      }
    }
    if (signal.aborted) throw Error('已取消导出')
    await output.finalize()
    if (signal.aborted) throw Error('已取消导出')
    return await disk.finish()
  } catch (e) {
    if (output && output.state !== 'finalized')
      await output.cancel().catch(() => {})
    await disk.remove()
    throw e
  } finally {
    capture?.restore()
    canvas.width = canvas.height = 1
  }
}

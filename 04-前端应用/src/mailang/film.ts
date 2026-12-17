import { CanvasSource, Output, Mp4OutputFormat, QUALITY_HIGH } from 'mediabunny'
import { createDiskOutput } from '../export/storage'
import type { createTrack } from './scene'
import type { Look } from './Appearance'
import type { Run } from '../tracks/sessions'
import { compareAt } from '../tracks/comparison'
import { interpolateSampleAt } from '../telemetry/laps'
export type Key = { time: number; pose: number[] }
export type Shot = {
  start: number
  end: number
  portrait: boolean
  size: number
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
  const { portrait, size, style, keys, start, end } = shot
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
    output.addVideoTrack(source, { frameRate: 30 })
    await output.start()
    const duration = end - start,
      count = Math.ceil(duration * 30 - 1e-7)
    let view = -100
    for (let i = 0; i < count; i++) {
      if (signal.aborted) throw Error('已取消导出')
      if (!capture.valid()) throw Error('三维画面已中断，请降低分辨率重试')
      const t = start + i / 30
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
      const cam =
        style === '自动运镜'
          ? [-1, 0, 1, 3, -1][Math.floor((t - start) / 5) % 5]
          : style === '跟随 A'
            ? 0
            : style === '跟随 B'
              ? 1
              : style === '全景' || style === '关键帧'
                ? 3
                : style === '俯视'
                  ? 4
                  : -1
      if (cam !== view) {
        scene.view(cam === 3 ? '全景' : cam === 4 ? '俯视' : '跟车')
        view = cam
      }
      scene.multi(frames, cam, ghost)
      if (style === '关键帧') {
        const j = keys.findIndex((k) => k.time >= t)
        const a = keys[j < 0 ? keys.length - 1 : Math.max(0, j - 1)],
          b = j < 0 ? a : keys[j]
        const k = a === b ? 0 : (t - a.time) / (b.time - a.time)
        capture.keyframe(a.pose, b.pose, k * k * (3 - 2 * k))
      }
      ctx.drawImage(capture.canvas, 0, 0, w, h)
      const pad = size * 0.04
      ctx.fillStyle = '#0d0e14da'
      ctx.beginPath()
      ctx.roundRect(pad, h - pad * 3.55, w - 2 * pad, pad * 2.55, pad * 0.36)
      ctx.fill()
      ctx.textBaseline = 'middle'
      for (const j of [0, 1, 2]) {
        const x = pad * 1.55 + (j * (w - 3 * pad)) / 3
        const r = pair[j],
          speed = r
            ? interpolateSampleAt(r.item.samples, frames[j].time)?.speed
            : 0
        ctx.fillStyle = j === 2 ? '#dbc5ff' : looks[j].color
        ctx.font = '600 ' + size * 0.023 + 'px system-ui'
        ctx.fillText(
          j === 2
            ? 'Δ B − A  /  ' + t.toFixed(2) + ' s'
            : frames[j].name +
                '   ' +
                r.driver.name +
                '   L' +
                r.item.lap.lapNum,
          x,
          h - pad * 2.86,
          w * 0.254,
        )
        ctx.fillStyle = '#ffffff'
        ctx.font = '700 ' + size * 0.036 + 'px system-ui'
        ctx.fillText(
          j === 2
            ? (delta > 0 ? '+' : '') + delta.toFixed(3) + ' s'
            : (speed ?? 0).toFixed(1) + ' km/h',
          x,
          h - pad * 1.8,
        )
      }
      await source.add(i / 30, Math.min(1 / 30, duration - i / 30))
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

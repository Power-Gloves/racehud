import { useEffect, useRef, useState } from 'react'

// One reader per file. Only decode visible cells, never seek the playback element.
export function useFilmstrip(file?: File, paused = false) {
  const [info, setInfo] = useState<{
    file: File
    poster?: string
    fps?: number
  }>()
  const [frames, setFrames] = useState<Map<number, string>>(new Map())
  const update = useRef<(times: number[]) => void>()
  const wanted = useRef<number[]>([])
  useEffect(() => {
    setFrames(new Map())
    setInfo((prev) => (prev?.file === file ? prev : undefined))
    if (!file || paused) return
    let stopped = false,
      busy = false
    let dispose: (() => void) | undefined
    async function start(source: File) {
      const { Input, ALL_FORMATS, BlobSource, CanvasSink } = await import(
        'mediabunny'
      )
      if (stopped) return
      const input = new Input({
        formats: ALL_FORMATS,
        source: new BlobSource(source),
      })
      dispose = () => input.dispose()
      const track = await input.getPrimaryVideoTrack()
      if (!track || stopped) return
      const fps = (await track.computePacketStats(120)).averagePacketRate
      if (stopped) return
      setInfo({ file: source, fps })
      const sink = new CanvasSink(track, {
        width: 192,
        height: 108,
        fit: 'cover',
        poolSize: 1,
      })
      const origin = await track.getFirstTimestamp()
      if (stopped) return
      const cache = new Map<number, string>()
      const canvas = document.createElement('canvas')
      canvas.width = 192
      canvas.height = 108
      const ctx = canvas.getContext('2d')!
      async function pump() {
        if (busy || stopped) return
        busy = true
        try {
          while (!stopped) {
            const time = [0, ...wanted.current].find((t) => !cache.has(t))
            if (time == null) break
            const frame = await sink.getCanvas(Math.max(origin, time))
            if (stopped) break
            if (frame) ctx.drawImage(frame.canvas, 0, 0)
            const url = frame ? canvas.toDataURL('image/jpeg', 0.78) : ''
            if (!time) setInfo({ file: source, fps, poster: url })
            cache.set(time, url)
            if (cache.size > 48) {
              const old = [...cache.keys()].find(
                (t) => t !== 0 && !wanted.current.includes(t),
              )
              if (old != null) cache.delete(old)
            }
            setFrames(new Map(cache))
          }
        } catch {
          if (!stopped) {
            update.current = undefined
            dispose?.()
          }
        } finally {
          busy = false
        }
      }
      update.current = () => void pump()
      void pump()
    }
    void start(file).catch(() => {
      if (!stopped) dispose?.()
    })
    return () => {
      stopped = true
      update.current = undefined
      dispose?.()
    }
  }, [file, paused])
  const request = useRef((times: number[]) => {
    wanted.current = times
    update.current?.(times)
  }).current
  return { info: info?.file === file ? info : undefined, frames, request }
}

export type Filmstrip = ReturnType<typeof useFilmstrip>

import { useEffect, useRef, useState } from 'react'
import type { VideoSector } from '../tracks/videoSectors'
import { compareTimeAt, type ComparableLap } from '../telemetry/lapCompare'
import { analysisAt, type LapAnalysis } from '../telemetry/lapAnalysis'

/** 两路视频以同一个播放时钟为准，换圈、暂停、卸载时停止旧的播放任务。 */
export function useComparePlayback(pair: readonly [ComparableLap, ComparableLap] | null, analysis: LapAnalysis | null) {
  const [elapsed, setElapsed] = useState(0)
  const [ready, setReady] = useState([false,false])
  const [loop, setLoop] = useState<VideoSector | null>(null)
  const [playing, setPlaying] = useState(false)
  const [playError, setPlayError] = useState('')
  const [mode, setMode] = useState<'time' | 'position'>('position')
  const videos = [useRef<HTMLVideoElement>(null), useRef<HTMLVideoElement>(null)]
  const elapsedRef = useRef(0)
  const clockStartRef = useRef(0)
  const positionMode = mode === 'position' && !!analysis?.points.length
  const maxTime = pair ? positionMode ? pair[0].lap.lapTime : Math.max(...pair.map(l => l.lap.lapTime)) : 0
  const cursor = analysis ? analysisAt(analysis, elapsed, 'timeA') : null
  const times = [elapsed, positionMode ? cursor?.timeB ?? elapsed : elapsed] as const

  function timesAt(t: number, selectedMode = mode) {
    return [t, selectedMode === 'position' && analysis?.points.length ? analysisAt(analysis, t, 'timeA')?.timeB ?? t : t]
  }

  useEffect(() => {
    setPlaying(false)
    setLoop(null)
    elapsedRef.current = 0
    setElapsed(0)
    setPlayError('')
    setReady(videos.map(v => !!v.current?.videoWidth && v.current.readyState >= 2))
    if (pair) pair.forEach((lap, index) => {
      const video = videos[index].current
      if (video) { video.pause(); video.currentTime = lap.videoStartSec }
    })
  }, [pair])

  useEffect(() => {
    if (!playing || !pair) return
    let alive = true
    let frame = 0
    const pending = [false, false]
    function resume(index: number) {
      const video = videos[index].current
      if (!video || pending[index] || !video.paused) return
      pending[index] = true
      void video.play().catch(() => { if (!alive) return; setPlaying(false); setPlayError('浏览器无法同时播放这两段视频，请暂停后拖动对比。') }).finally(() => { pending[index] = false })
    }
    clockStartRef.current = performance.now() - elapsedRef.current * 1000
    pair.forEach((lap, index) => {
      const video = videos[index].current
      if (!video) return
      const t = timesAt(elapsedRef.current)[index]
      video.currentTime = compareTimeAt(lap, t)
      if (t < lap.lap.lapTime) resume(index)
    })
    const tick = () => {
      const now = performance.now()
      let next = Math.min(maxTime, (now - clockStartRef.current) / 1000)
      if (loop && next >= loop.end) {
        next = loop.start
        clockStartRef.current = now - next * 1000
        pair.forEach((lap, index) => {
          const video = videos[index].current
          if (video) video.currentTime = compareTimeAt(lap, timesAt(next)[index])
        })
      }
      elapsedRef.current = next
      setElapsed(next)
      const localTimes = timesAt(next)
      pair.forEach((lap, index) => {
        const video = videos[index].current
        if (!video) return
        const target = compareTimeAt(lap, localTimes[index])
        if (index === 1 && positionMode && analysis) {
          const before = analysisAt(analysis, Math.max(0, next - .15), 'timeA')
          const after = analysisAt(analysis, Math.min(maxTime, next + .15), 'timeA')
          const rate = before && after && after.timeA > before.timeA ? (after.timeB - before.timeB) / (after.timeA - before.timeA) : 1
          video.playbackRate = Math.max(.25, Math.min(3, rate))
        } else video.playbackRate = 1
        if (localTimes[index] >= lap.lap.lapTime) video.pause()
        else resume(index)
        if (!video.seeking && Math.abs(video.currentTime - target) > .18) video.currentTime = target
      })
      if (next < maxTime) frame = requestAnimationFrame(tick)
      else setPlaying(false)
    }
    frame = requestAnimationFrame(tick)
    return () => {
      alive = false
      cancelAnimationFrame(frame)
      videos.forEach(ref => ref.current?.pause())
    }
  }, [playing, pair, maxTime, positionMode, analysis, loop])

  function seek(t: number, selectedMode = mode) {
    const limit = pair ? selectedMode === 'position' && analysis?.points.length ? pair[0].lap.lapTime : Math.max(...pair.map(l => l.lap.lapTime)) : 0
    const next = Math.max(0, Math.min(limit, t))
    elapsedRef.current = next
    setElapsed(next)
    if (loop && (next < loop.start || next >= loop.end)) setLoop(null)
    if (playing) clockStartRef.current = performance.now() - next * 1000
    if (pair) pair.forEach((lap, index) => {
      const video = videos[index].current
      if (video) video.currentTime = compareTimeAt(lap, timesAt(next, selectedMode)[index])
    })
  }

  return { elapsed, ready, setReady, playing, setPlaying, playError, setPlayError, mode, setMode, videos, elapsedRef, positionMode, maxTime, cursor, times, timesAt, seek, loop, setLoop }
}

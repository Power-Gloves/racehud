import { useRef } from 'react'
import { lapClock } from '../telemetry/session'
import { snapOffset } from '../telemetry/time'
import './sync-marker.css'

interface Props {
  track: 'GPS' | '视频'
  top: number
  offset: number
  duration: number
  mark: number | null
  setMark: (time: number | null) => void
  target: number | null
  aligned: boolean
  x: number | null
  width: number
  playhead: number
  pxPerMs: number
  onPause: () => void
  onMove: (offset: number) => void
}

export function SyncMarker({
  track, top, offset, duration, mark, setMark, target, aligned, x, width, playhead, pxPerMs, onPause, onMove,
}: Props) {
  const drag = useRef<{ x: number; origin: number; scale: number } | null>(null)
  const current = playhead - offset
  const outside = current < -0.001 || current > duration + 0.001
  const action = (mark == null ? '添加' : '更新') + track + '关键帧'
  const time = mark == null ? '' : lapClock(mark / 1000, 3)

  return (
    <div className="sync-row" data-track={track} data-aligned={aligned} style={{ top }}>
      <div className="sync-tools" data-right={x != null && x >= -13 && x < Math.min(164, width / 2)}>
        <button type="button" aria-label={action} disabled={outside}
          title={outside ? '请先将轨道拖到播放头下方' : '在播放头处' + action}
          onClick={() => { onPause(); setMark(Math.max(0, Math.min(duration, current))) }}>
          <span aria-hidden="true" className="sync-symbol" data-set={mark != null} />
          {track} {mark == null ? '打点' : '重新打点'}
        </button>
        {mark != null && <button type="button" className="sync-remove" aria-label={'清除' + track + '关键帧'}
          title={'清除' + track + '关键帧 ' + time} onClick={() => setMark(null)}>×</button>}
      </div>
      {mark != null && x != null && <button type="button" className="sync-pin"
        style={{ left: x }} tabIndex={x < 0 || x > width ? -1 : 0}
        aria-label={track + '关键帧 ' + time}
        title={track + ' ' + time + ' · 左右拖动对齐，方向键微调，回车吸附，删除键清除'}
        onPointerDown={e => {
          if (!e.isPrimary || e.button !== 0) return
          onPause()
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = { x: e.clientX, origin: offset, scale: pxPerMs }
        }}
        onPointerMove={e => {
          const start = drag.current
          if (!start || !e.currentTarget.hasPointerCapture(e.pointerId)) return
          const next = start.origin + (e.clientX - start.x) / start.scale
          // 只吸附正在拖动的菱形，直接拖轨道时仍可自由微调。
          onMove(snapOffset(next, mark, target, start.scale))
        }}
        onLostPointerCapture={() => { drag.current = null }}
        onClick={e => {
          if (e.detail === 0 && target != null) { onPause(); onMove(target - mark) }
        }}
        onKeyDown={e => {
          if (e.key === 'Delete' || e.key === 'Backspace') {
            e.preventDefault()
            setMark(null)
          } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault()
            onPause()
            onMove(offset + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 100 : 10))
          }
        }}
      />}
    </div>
  )
}

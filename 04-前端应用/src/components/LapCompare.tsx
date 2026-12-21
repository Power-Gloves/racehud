import { Icon } from '../mailang/Instruments'
import { ModeHeader } from './ModeHeader'
import { lapClock as formatTime } from '../telemetry/session'
import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Sample } from '../types'
import { interpolateSampleAt } from '../telemetry/laps'
import { compareTimeAt, type ComparableLap } from '../telemetry/lapCompare'
import { analysisAt } from '../telemetry/lapAnalysis'
import { videoSectors, type VideoSector } from '../tracks/videoSectors'
import { SectorPanel } from './SectorPanel'
import LapComparisonChart from './LapComparisonChart'
import { useComparePlayback } from '../hooks/useComparePlayback'
import './lapCompare.css'

interface Props {
  videoUrl: string
  laps: ComparableLap[]
  samples: Sample[]
  unit: 'kph' | 'mph'
  onClose: () => void
  onTrack: () => void
}

const COLORS = ['#59b5ff', '#fb923c'] as const

export default function LapCompare({ videoUrl, laps, samples, unit, onClose, onTrack }: Props) {
  const [firstNum, setFirstNum] = useState(laps[0]?.lap.lapNum)
  const [secondNum, setSecondNum] = useState(laps[1]?.lap.lapNum)
  const first = laps.find(l => l.lap.lapNum === firstNum) ?? laps[0]
  const second = laps.find(l => l.lap.lapNum === secondNum) ?? laps.find(l => l !== first)
  const pair = useMemo(() => first && second ? [first, second] as const : null, [first, second])
  const result = useMemo(() => pair ? videoSectors(pair, samples) : null, [pair, samples])
  const analysis = result?.analysis ?? null
  const { elapsed, ready, setReady, playing, setPlaying, playError, setPlayError, setMode, videos, elapsedRef, positionMode, maxTime, cursor, times, timesAt, seek } = useComparePlayback(pair, analysis)

  const rows = result?.rows
  const active = rows?.find(r => elapsed < r.end) ?? rows?.[rows.length - 1]
  function jump(time: number) {
    setPlaying(false)
    setMode('position')
    seek(time, 'position')
  }
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && !event.repeat && !event.defaultPrevented && !event.isComposing) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const delta = pair ? pair[1].lap.lapTime - pair[0].lap.lapTime : 0
  const speedUnit = unit === 'mph' ? 'mph' : 'km/h'
  const toggle = () => {
    setPlayError('')
    if (!playing && elapsedRef.current >= maxTime) seek(0)
    setPlaying(v => !v)
  }

  return createPortal(
    <div className="lap-compare" role="dialog" aria-modal="true" aria-label="双圈对比">
      <ModeHeader active="compare" context={<span>双圈视频对比</span>} work={onClose} track={onTrack}>
        <div className="compare-summary" title="整圈用时差（B − A）">
          {delta === 0 ? '圈时相同' : delta > 0 ? 'B 圈慢' : 'B 圈快'}
          <strong style={{ color: delta === 0 ? 'inherit' : delta > 0 ? '#ff6868' : '#52dfae' }}>{Math.abs(delta).toFixed(3)} s</strong>
        </div>
      </ModeHeader>
      <div className="compare-workspace">
        {pair && <>
          <div className="compare-videos">
            {pair.map((lap, index) => {
              const current = interpolateSampleAt(lap.samples, lap.lap.startT + Math.min(times[index], lap.lap.lapTime) * 1000)
              return <section key={`${index}-${lap.lap.lapNum}`} className="compare-panel compare-video-panel">
                <div className="compare-panel-head">
                  <div className="compare-lap">
                    <b style={{ background: COLORS[index] }}>{index ? 'B' : 'A'}</b>
                    <select aria-label={index === 0 ? '参考 A 圈' : '对比 B 圈'} value={lap.lap.lapNum} onChange={e => index === 0 ? setFirstNum(+e.target.value) : setSecondNum(+e.target.value)} className="compare-select">
                      {laps.filter(option => option.lap.lapNum !== pair[1 - index].lap.lapNum).map(option => <option key={option.lap.lapNum} value={option.lap.lapNum}>第 {option.lap.lapNum} 圈　{formatTime(option.lap.lapTime, 3)}{option.lap.isBest ? ' ★' : ''}</option>)}
                    </select>
                  </div>
                  <strong className="compare-speed" style={{ color: COLORS[index] }}>
                    {current ? (current.speed * (unit === 'mph' ? .621371 : 1)).toFixed(1) : '—'} <small>{speedUnit}</small>
                  </strong>
                </div>
                <div className="compare-video">
                  {!ready[index] && <span className="video-wait">{playError || '正在加载画面…'}</span>}
                  <video onCanPlay={e => {
                      if (e.currentTarget.videoWidth) setReady(old => old[index] ? old : old.map((r, i) => index === i || r))
                    }} onLoadedData={e => {
                      if (!e.currentTarget.videoWidth) {
                        setPlaying(false)
                        setPlayError((index ? 'B' : 'A') + ' 圈未解码出视频画面，请检查浏览器的解码支持')
                      }
                    }}
                    onError={() => {setPlaying(false);setPlayError((index ? 'B' : 'A') + ' 圈无法解码，请检查视频格式')}} ref={videos[index]} src={videoUrl} preload="auto" playsInline muted={index === 1 || positionMode} onLoadedMetadata={e => { e.currentTarget.currentTime = compareTimeAt(lap, timesAt(elapsedRef.current)[index]) }} className="h-full w-full object-contain" /></div>
                <div className="compare-video-readings">
                  <span title="已行驶里程 / 全圈里程">
                    <Icon name="trail" />
                    {Math.max(0, (current?.distance ?? lap.samples[0].distance) - lap.samples[0].distance).toFixed(1)}
                    <span> / {(lap.samples[lap.samples.length - 1].distance - lap.samples[0].distance).toFixed(1)} m</span>
                  </span>
                  <b title="本圈用时">{formatTime(Math.min(times[index], lap.lap.lapTime), 3)}</b>
                </div>
              </section>
            })}
          </div>
          <div className="compare-controls">
            <div className="compare-control-row">
              <div className="compare-transport">
                <button aria-label="回到起点" title="回到起点" onClick={() => seek(0)}><Icon name="prev" /></button>
                <button onClick={toggle} disabled={!ready.every(Boolean)} className="compare-play" aria-label={playing ? '暂停' : '播放'}>
                  <Icon name={playing ? 'pause' : 'play'} />
                </button>
              </div>
              <div className="compare-mode" role="group" aria-label="回放对齐方式">
                {(['time', 'position'] as const).map(option => <button key={option}
                  disabled={option === 'position' && !analysis?.points.length}
                  title={option === 'position' ? 'B 圈跟随 A 圈位置调整播放速度，两路静音' : '按过线后的用时同步，播放 A 圈声音'}
                  aria-pressed={positionMode === (option === 'position')}
                  onClick={() => { setPlaying(false); setMode(option); seek(elapsedRef.current, option) }}>
                  {option === 'position' ? '距离同步' : '时间同步'}
                </button>)}
              </div>
              <input type="range" min="0" max={maxTime} step="any" value={elapsed} onChange={e => seek(+e.target.value)} aria-label="对比进度"
                style={{ background: `linear-gradient(to right,#0a84ff ${maxTime ? elapsed / maxTime * 100 : 0}%,#49494d 0)` }} />
              <div className="compare-clock">{formatTime(elapsed, 3)} <span>/ {formatTime(maxTime, 3)}</span></div>
            </div>
            {playError && <p className="mt-2 text-sm text-amber-300">{playError}</p>}
            {analysis?.points.length && analysis.warning ? <p className="mt-2 text-xs text-amber-300">{analysis.warning}</p> : null}
            {!active && result && analysis?.alignment === 'position' && <p className="mt-2 text-sm text-amber-300">{result.source}</p>}
          </div>
          <div className="compare-analysis-grid" data-sectors={!!active}>
            <RouteCompare pair={pair} times={times} active={active} />
            {analysis && <LapComparisonChart analysis={analysis} cursor={cursor} unit={unit}
              sector={active} onSeekDistance={distance => { const point = analysisAt(analysis, distance); if (point) jump(point.timeA) }} />}
            {active && result && <SectorPanel key={firstNum + '-' + secondNum} rows={result.rows}
              source={result.source} active={active} unit={unit} jump={jump} />}
          </div>
        </>}
      </div>
    </div>, document.body,
  )
}

function RouteCompare({ pair, times, active }: { pair: readonly [ComparableLap, ComparableLap]; times: readonly [number, number]; active?: VideoSector }) {
  const map = useMemo(() => {
    const points = pair.flatMap(l => l.samples)
    let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity
    for (const point of points) {
      minLat = Math.min(minLat, point.lat); maxLat = Math.max(maxLat, point.lat)
      minLng = Math.min(minLng, point.lng); maxLng = Math.max(maxLng, point.lng)
    }
    const lat0 = (minLat + maxLat) / 2
    const lng0 = (minLng + maxLng) / 2
    const cos = Math.cos(lat0 * Math.PI / 180)
    const widthMeters = (maxLng - minLng) * 111195 * cos
    const heightMeters = (maxLat - minLat) * 111195
    const rotated = widthMeters > heightMeters * 1.4
    const xy = (s: Sample) => {
      const x = (s.lng - lng0) * 111195 * cos
      const y = -(s.lat - lat0) * 111195
      return rotated ? { x: -y, y: x } : { x, y }
    }
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
    for (const point of points) {
      const p = xy(point)
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x)
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y)
    }
    const scale = Math.min(310 / Math.max(1, maxX - minX), 260 / Math.max(1, maxY - minY))
    const project = (s: Sample) => { const p = xy(s); return { x: 180 + (p.x - (minX + maxX) / 2) * scale, y: 155 + (p.y - (minY + maxY) / 2) * scale } }
    return { paths: pair.map(l => l.samples.map((s, i) => { const p = project(s); return `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}` }).join(' ')), project, rotated }
  }, [pair])
  const highlight = useMemo(() => {
    if (!active) return
    const { samples, lap } = pair[0]
    const start = lap.startT + active.start * 1000, end = lap.startT + active.end * 1000
    return [interpolateSampleAt(samples, start)!, ...samples.filter(p => p.t > start && p.t < end),
      interpolateSampleAt(samples, end)!].map(s => {
      const p = map.project(s)
      return p.x + ',' + p.y
    }).join(' ')
  }, [active, map, pair])
  const difference = pair[1].samples[pair[1].samples.length-1].distance - pair[1].samples[0].distance
    - (pair[0].samples[pair[0].samples.length-1].distance - pair[0].samples[0].distance)
  return <section className="compare-panel compare-map-panel">
    <div className="compare-panel-head">
      <h3><Icon name="map" />行车线</h3>
      <span title={map.rotated ? '两圈同一比例，共同旋转' : '两圈同一比例'}>
        {Math.abs(difference) < .05 ? '两圈等长' : (difference > 0 ? 'B 圈多 ' : 'A 圈多 ') + Math.abs(difference).toFixed(1) + ' m'}
      </span>
    </div>
    <div className="compare-map-surface">
    <svg viewBox="0 0 360 310" className="compare-map" role="img" aria-label="两圈行车线叠加图">
      <path d={map.paths[0]} fill="none" stroke="#ffffff19" strokeWidth="11" strokeLinejoin="round" />
      {highlight && <polyline points={highlight} fill="none" stroke="#fff" opacity=".55" strokeWidth="14" strokeLinejoin="round" strokeLinecap="round" />}
      <path d={map.paths[0]} fill="none" stroke={COLORS[0]} strokeWidth="3" strokeLinejoin="round" opacity=".85" />
      <path d={map.paths[1]} fill="none" stroke={COLORS[1]} strokeWidth="3" strokeLinejoin="round" opacity=".85" />
      {pair.map((lap, i) => {
        const point = interpolateSampleAt(lap.samples, lap.lap.startT + Math.min(times[i], lap.lap.lapTime) * 1000)
        if (!point) return null
        const p = map.project(point)
        return <g key={lap.lap.lapNum}><circle cx={p.x} cy={p.y} r={i ? 4 : 8} fill={COLORS[i]} stroke="#181818" strokeWidth="2" /><text x={p.x + (i ? 10 : -20)} y={p.y - 10} fill={COLORS[i]} fontSize="13" fontWeight="bold">{i ? 'B' : 'A'}</text></g>
      })}
    </svg>
    </div>
  </section>
}

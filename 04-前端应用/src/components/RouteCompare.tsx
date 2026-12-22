import { useEffect, useMemo, useRef, useState } from 'react'
import type { ComparableLap } from '../telemetry/lapCompare'
import { interpolateSampleAt } from '../telemetry/laps'
import type { VideoSector } from '../tracks/videoSectors'
import type { Sample } from '../types'
import { Icon } from '../mailang/Instruments'

interface Props {
  pair: readonly [ComparableLap, ComparableLap]
  times: readonly [number, number]
  rows: VideoSector[]
  active?: VideoSector
  unit: 'kph' | 'mph'
  jump: (time: number) => void
}
const colors = ['#59b5ff', '#ff943f']
const home = { x: 0, y: 0, scale: 1 }
function zoom(view: typeof home, ratio: number, x = 0, y = 0) {
  const scale = Math.min(10, Math.max(1, view.scale * ratio))
  const k = scale / view.scale
  return scale === 1 ? home : { scale, x: x + (view.x - x) * k, y: y + (view.y - y) * k }
}

export function RouteCompare({ pair, times, active, rows, unit, jump }: Props) {
  const surface = useRef<HTMLDivElement>(null)
  const [size, resize] = useState([300, 400])
  const [width, height] = size
  const [mode, setMode] = useState(0)
  const [driver, setDriver] = useState(0)
  const [view, setView] = useState(home)
  const drag = useRef<{ x: number; y: number }>()
  useEffect(() => {
    setView(home)
    if (!rows.length && mode === 2) setMode(0)
  }, [pair, rows])
  useEffect(() => {
    const el = surface.current!
    const observer = new ResizeObserver(([entry]) => {
      resize([entry.contentRect.width, entry.contentRect.height])
      setView(home)
    })
    observer.observe(el)
    function wheel(e: WheelEvent) {
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      setView(v => zoom(v, Math.exp(-e.deltaY * .0016), e.clientX - rect.left - rect.width / 2, e.clientY - rect.top - rect.height / 2))
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => { observer.disconnect(); el.removeEventListener('wheel', wheel) }
  }, [])
  const map = useMemo(() => {
    const points = pair.flatMap(l => l.samples)
    let south = Infinity, north = -Infinity, west = Infinity, east = -Infinity
    for (const p of points) {
      south = Math.min(south, p.lat); north = Math.max(north, p.lat)
      west = Math.min(west, p.lng); east = Math.max(east, p.lng)
    }
    const lat = (north + south) / 2, lng = (east + west) / 2
    const cos = Math.cos(lat * Math.PI / 180)
    const dx = Math.max(1e-8, (east - west) * cos), dy = Math.max(1e-8, north - south)
    const scale = (a: number, b: number) => Math.max(1, Math.min((width - 50) / a, (height - 50) / b))
    const rotated = scale(dy, dx) > scale(dx, dy) * 1.12
    const k = rotated ? scale(dy, dx) : scale(dx, dy)
    const project = (p: Sample) => {
      const x = (p.lng - lng) * cos * k, y = (lat - p.lat) * k
      return rotated ? { x: -y, y: x } : { x, y }
    }
    const coord = (p: Sample) => {
      const { x, y } = project(p)
      return x.toFixed(2) + ',' + y.toFixed(2)
    }
    const { samples, lap } = pair[0]
    const bands = rows.map(row => {
      const start = lap.startT + row.start * 1000, end = lap.startT + row.end * 1000
      const segment = [interpolateSampleAt(samples, start)!, ...samples.filter(p => p.t > start && p.t < end), interpolateSampleAt(samples, end)!]
      const mid = project(interpolateSampleAt(samples, (start + end) / 2)!)
      return { row, mid, path: segment.map(coord).join(' ') }
    })
    const max = Math.max(.001, ...rows.map(row => Math.abs(row.delta)))
    return { bands, max, project, coord, paths: pair.map(l => l.samples.map(coord).join(' ')) }
  }, [pair, rows, width, height])
  const heat = useMemo(() => {
    if (mode !== 1) return
    const samples = pair[driver].samples
    let low = Infinity, high = -Infinity
    for (const p of samples) { low = Math.min(low, p.speed); high = Math.max(high, p.speed) }
    const step = Math.ceil(samples.length / 480)
    const segments = []
    for (let i = 0; i < samples.length - 1; i += step) {
      const p = samples[i]
      const rate = (p.speed - low) / Math.max(.01, high - low)
      segments.push(<polyline key={i} points={samples.slice(i, i + step + 1).map(map.coord).join(' ')}
        stroke={'hsl(' + (215 - 180 * rate) + ' 90% 62%)'} strokeWidth="5" vectorEffect="non-scaling-stroke"/>)
    }
    return { low, high, segments }
  }, [mode, map, driver, pair])
  const length = (l: ComparableLap) => l.samples[l.samples.length - 1].distance - l.samples[0].distance
  const difference = length(pair[1]) - length(pair[0])
  const speed = (v: number) => Math.round(v * (unit === 'mph' ? .621371 : 1))
  const selected = map.bands.find(b => b.row === active)
  const centerX = width / 2 + view.x, centerY = height / 2 + view.y
  const labels: { x: number; y: number }[] = []
  return <section className="compare-panel compare-map-panel">
    <div className="compare-panel-head">
      <h3><Icon name="map" />行车线</h3>
      <span title="两圈保持同一比例">{Math.abs(difference) < .05 ? '两圈等长' : (difference > 0 ? 'B 圈多 ' : 'A 圈多 ') + Math.abs(difference).toFixed(1) + ' m'}</span>
    </div>
    <div className="route-options compare-mode">
      {['走线', '速度', '时间损失'].map((name, i) => <button key={i} disabled={i === 2 && !rows.length}
        aria-pressed={mode === i} onClick={() => setMode(i)}>{name}</button>)}
    </div>
    <div className="compare-map-surface" ref={surface}>
      <svg className="compare-map" aria-label="两圈行车线叠加图"
        onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = {x:e.clientX,y:e.clientY} }}
        onLostPointerCapture={() => {drag.current = undefined}}
        onPointerMove={e => {
          if (!drag.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return
          const dx = e.clientX - drag.current.x, dy = e.clientY - drag.current.y
          drag.current = {x:e.clientX,y:e.clientY}
          setView(v => ({...v, x: v.x + dx, y: v.y + dy}))
        }} onDoubleClick={() => setView(home)}>
        <g transform={'translate(' + centerX + ' ' + centerY + ') scale(' + view.scale + ')'} fill="none" strokeLinecap="round" strokeLinejoin="round">
          <polyline points={map.paths[0]} stroke="#ffffff15" strokeWidth="10" vectorEffect="non-scaling-stroke"/>
          {selected && <polyline points={selected.path} stroke="#ffffff77" strokeWidth="12" vectorEffect="non-scaling-stroke"/>}
          {mode === 0 && map.paths.map((path,i) => <polyline key={i} points={path} stroke={colors[i]} strokeWidth="2.3" vectorEffect="non-scaling-stroke"/>)}
          {heat?.segments}
          {mode === 2 && map.bands.map(({ row, path }) => <polyline key={row.s.name} points={path} strokeWidth="5"
            stroke={Math.abs(row.delta) < .0005 ? '#aaa' : row.delta < 0 ? '#42dfab' : '#ff686e'} vectorEffect="non-scaling-stroke"
            opacity={.3 + .7 * Math.abs(row.delta) / map.max}/>)}
        </g>
        {pair.map((l,i) => {
          const point = interpolateSampleAt(l.samples, l.lap.startT + times[i] * 1000)
          if (!point) return null
          const p = map.project(point)
          const x = centerX + p.x * view.scale, y = centerY + p.y * view.scale
          return <g key={i}><circle cx={x} cy={y} r={i ? 4 : 7} fill={colors[i]} stroke="#151518" strokeWidth="1.5"/>
            <text x={x + (i ? 8 : -17)} y={y - 8} fill={colors[i]} stroke="#19191b" strokeWidth="3" paintOrder="stroke" fontSize="12" fontWeight="bold">{i ? 'B' : 'A'}</text></g>
        })}
      </svg>
      {map.bands.map(({row,mid}) => {
        if (row.s.direction === '直道') return null
        const x = centerX + mid.x * view.scale, y = centerY + mid.y * view.scale
        if (x < 0 || x > width || y < 0 || y > height) return null
        const label = [[0, -19],[0, 19],[23,0],[-23,0]].map(([dx,dy]) => ({x:x+dx,y:y+dy}))
          .find(p => p.x > 13 && p.x < width - 13 && p.y > 9 && p.y < height - 9 &&
            !labels.some(q => Math.abs(p.x-q.x) < 30 && Math.abs(p.y-q.y) < 19))
        if (!label) return null
        labels.push(label)
        return <button className="route-turn" key={row.s.name} aria-label={'定位 ' + row.s.name}
          aria-current={active === row} onClick={() => jump(row.start)} style={{left:label.x,top:label.y}}>{row.s.name}</button>
      })}
    </div>
    <div className="route-footer">
      {heat ? <><button title="切换速度参考圈" onClick={() => setDriver(1-driver)}>{driver ? 'B' : 'A'} ⇄</button>
        <span>{speed(heat.low)}</span><i/><span>{speed(heat.high)} {unit === 'mph' ? 'mph' : 'km/h'}</span></>
        : mode === 2 ? <><span className="gain">B 快</span><span className="loss">B 慢</span></> : <>
          <button aria-label="放大行车线" onClick={() => setView(v => zoom(v, 1.5))}>＋</button>
          <button aria-label="缩小行车线" disabled={view.scale === 1} onClick={() => setView(v => zoom(v, 1/1.5))}>−</button>
          <span>{view.scale.toFixed(1)}×</span>
        </>}
      <button onClick={() => setView(home)}>复位</button>
    </div>
  </section>
}

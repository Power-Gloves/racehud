import { useEffect, useId, useMemo, useRef, useState, type PointerEvent } from 'react'
import { analysisAt, type AnalysisPoint, type LapAnalysis } from '../telemetry/lapAnalysis'
import { plotRange, plotSections, plotWindow, scaleLimits, signed, type Axis } from '../telemetry/comparePlot'
import type { VideoSector } from '../tracks/videoSectors'
import './comparePlot.css'

const blue = '#55b2ff', orange = '#ff9a45', red = '#ff777e', green = '#45ddaf'
const color = (n: number) => Math.abs(n) < .0005 ? '#c5c5cb' : n > 0 ? red : green
interface Props {
  analysis: LapAnalysis
  cursor: AnalysisPoint | null
  rows: VideoSector[]
  unit: 'kph' | 'mph'
  axis?: Axis
  trackDistance?: boolean
  compact?: boolean
  resolve?: (position: number) => AnalysisPoint
  onSeek: (point: AnalysisPoint) => void
  onPreview: (point: AnalysisPoint | null) => void
  onSection: (row: VideoSector) => void
}

export default function LapComparisonChart({ analysis, cursor, unit, rows, axis = 'distance', trackDistance, compact, resolve, onSeek, onPreview, onSection }: Props) {
  const chart = useRef<SVGSVGElement>(null)
  const id = useId().replace(/:/g, '')
  const [size, resize] = useState([700, 320])
  const [bars, setBars] = useState(false)
  const segmented = bars && !!rows.length
  const [hover, setHover] = useState<AnalysisPoint | null>(null)
  const length = analysis.points[analysis.points.length - 1]?.[axis] || 1
  const [range, setRange] = useState<[number, number]>([0, length])
  const [from, to] = range, span = to - from
  const [width, height] = size
  const small = height < 235
  const left = small ? 42 : 49, right = width - 18
  const top = rows.length ? (small ? 25 : 35) : 20
  const bottom = height - (small ? 20 : 27)
  const split = top + (bottom - top) * .55
  const pad = small ? 6 : 14
  const unitName = unit === 'mph' ? 'mph' : 'km/h'
  const factor = unit === 'mph' ? .621371 : 1
  const value = hover ?? cursor
  const position = cursor?.[axis] ?? 0
  const sections = useMemo(() => plotSections(analysis, rows, axis, trackDistance), [analysis, rows, axis, trackDistance])
  // 时间同步时 B 车的播放时间与过同一位置的用时不同。
  const arrivalA = hover ? Math.min(hover.timeA, rows[rows.length - 1]?.end ?? Infinity) : 0
  const active = sections.find(s => (value?.[axis] ?? 0) < s.to) ?? sections[sections.length - 1]
  const x = (v: number) => left + (v - from) / span * (right - left)
  const edge = (v: number) => Math.min(right, Math.max(left, x(v)))
  const visible = sections.filter(s => s.to > from && s.from < to)
  function preview(point: AnalysisPoint | null) {
    setHover(point)
    onPreview(point)
  }
  useEffect(() => {
    const svg = chart.current
    if (!svg) return
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      if (width && height) resize([width, height])
    })
    observer.observe(svg)
    return () => observer.disconnect()
  }, [analysis])
  useEffect(() => {
    if (position < from - .001 || position > to + .001)
      setRange(plotRange(position + span / 4, span, length))
  }, [position, length, from, to, span])
  // 换圈或切换横轴时重置到全圈，优先于播放头跟随。
  useEffect(() => { setRange([0, length]); preview(null) }, [analysis, axis, length])

  // 曲线、交叉区域和刻度只在缩放、换圈或调整窗口时重算。
  const graph = useMemo(() => {
    const points = plotWindow(analysis, axis, from, to)
    if (!points.length) return
    const speeds = scaleLimits(points.flatMap(p => [p.speedA * factor, p.speedB * factor]), false)
    const deltas = scaleLimits(segmented ? visible.map(s => s.row.delta) : points.map(p => p.delta), true)
    const sy = (v: number) => split - pad - (v * factor - speeds.min) / (speeds.max - speeds.min) * (split - top - pad * 2)
    const dy = (v: number) => bottom - pad - (v - deltas.min) / (deltas.max - deltas.min) * (bottom - split - pad * 2)
    const path = (get: (p: AnalysisPoint) => number) => points.map((p, i) =>
      (i ? 'L' : 'M') + x(p[axis]).toFixed(2) + ',' + get(p).toFixed(2)).join('')
    const a = path(p => sy(p.speedA)), b = path(p => sy(p.speedB)), delta = path(p => dy(p.delta))
    const floor = 'L' + right + ',' + split + 'H' + left + 'Z'
    const area = delta + 'L' + right + ',' + dy(0) + 'H' + left + 'Z'
    const ticks = (min: number, max: number, speed: boolean) => {
      const vals = [max, min]
      if (height > 210) {
        const tick = !speed && max > 0 && min < 0 ? 0 : (max + min) / 2
        if (speed || Math.min(dy(tick) - dy(max), dy(min) - dy(tick)) > 16) vals.splice(1, 0, tick)
      }
      return vals.map(v => ({ y: speed ? sy(v / factor) : dy(v),
        label: speed ? String(+v.toFixed(1)) : signed(v, max - min < 1 || Math.abs(v * 10 - Math.round(v * 10)) > .0001 ? 2 : 1) }))
    }
    const labels: { x: number; y: number; text: string; color: string }[] = []
    if (!small && width > 440) {
      // 标出各弯道可见曲线的最低点，给相邻读数留出间距。
      for (const s of visible) {
        if (s.row.s.direction === '直道' || x(s.to) - x(s.from) < 46 || s.from < from || s.to > to) continue
        const part = points.filter(p => p[axis] >= s.from && p[axis] <= s.to)
        if (!part.length) continue
        for (const key of ['speedA', 'speedB'] as const) {
          const p = part.reduce((u, v) => u[key] < v[key] ? u : v)
          if (p === part[0] || p === part[part.length - 1]) continue
          const px = x(p[axis]), py = sy(p[key]) + 16
          if (px < left + 17 || px > right - 17 || py > split - 4) continue
          if (labels.some(l => Math.abs(l.x - px) < 35 && Math.abs(l.y - py) < 15)) continue
          if (points.some(q => Math.abs(x(q[axis]) - px) < 17 &&
            (Math.abs(sy(q.speedA) - py + 4) < 10 || Math.abs(sy(q.speedB) - py + 4) < 10))) continue
          labels.push({ x: px, y: py, text: (p[key] * factor).toFixed(1), color: key === 'speedA' ? blue : orange })
        }
      }
    }
    return { sy, dy, a, b, delta, floor, area, labels,
      ticks: [...ticks(speeds.min, speeds.max, true), ...ticks(deltas.min, deltas.max, false)] }
  }, [analysis, axis, range, factor, height, width, sections, segmented])

  function readPoint(position: number) {
    const clamped = Math.max(0, Math.min(length, position))
    return resolve ? resolve(clamped) : analysisAt(analysis, clamped, axis)
  }
  function pointAt(e: PointerEvent<SVGSVGElement>) {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left
    return readPoint(from + Math.min(1, Math.max(0, (px - left) / (right - left))) * span)
  }
  function focus(section: typeof sections[number]) {
    preview(null)
    const mid = (section.from + section.to) / 2
    setRange(plotRange(mid, (section.to - section.from) * 1.36, length))
    onSection(section.row)
  }
  const ticks = Math.max(2, Math.min(10, Math.floor((right - left) / 100)))
  const px = value ? x(value[axis]) : -1
  const zero = graph?.dy(0) ?? 0
  return <section className={'rh-plot' + (compact ? ' rh-plot-compact' : '')} aria-label="速度与秒差分析">
    <div className="rp-header">
      <div className="rp-switch" role="group" aria-label="秒差显示" title="B 用时减 A 用时，红色表示 B 慢，绿色表示 B 快">
        <button aria-pressed={!segmented} onClick={() => setBars(false)}>累计秒差</button>
        {!!rows.length && <button aria-pressed={segmented} onClick={() => setBars(true)}>分段秒差</button>}
      </div>
      {value && <div className="rp-values">
        <span>{!segmented && active ? active.row.s.name + ' · ' : ''}{value[axis].toFixed(axis === 'distance' ? 0 : 2)} {axis === 'distance' ? 'm' : 's'}</span>
        <strong style={{ color: blue }}>A {(value.speedA * factor).toFixed(1)}</strong>
        <strong style={{ color: orange }}>B {(value.speedB * factor).toFixed(1)}</strong>
        <span className="rp-diff">速度差 {signed((value.speedB - value.speedA) * factor, 1)} {unitName}</span>
        <strong title="B 用时减 A 用时" style={{ color: color(segmented && active ? active.row.delta : value.delta) }}>
          {segmented && active ? active.row.s.name : 'Δ'} {signed(segmented && active ? active.row.delta : value.delta, 3)} s
        </strong>
      </div>}
      <div className="rp-tools">
        <button disabled={!graph || span <= length / 64 + 1e-6} onClick={() => setRange(plotRange(position, span / 2, length))} aria-label="放大当前分析区段">＋</button>
        <button disabled={span >= length} onClick={() => setRange(plotRange(position, span * 2, length))} aria-label="缩小分析区段">−</button>
        <button disabled={span >= length} onClick={() => setRange([0, length])}>全圈</button>
      </div>
    </div>
    {!graph ? <p>{analysis.warning}</p> : <div className="rp-body">
      <svg ref={chart} className="compare-chart" tabIndex={0} role="group" aria-label="速度与秒差，左右键定位，点击分段名称放大"
        onPointerDown={e => {
          const point = pointAt(e)
          if (!point) return
          if (segmented && e.clientY - e.currentTarget.getBoundingClientRect().top > split) {
            const section = visible.find(s => point[axis] < s.to) ?? visible[visible.length - 1]
            if (section && point[axis] >= section.from && point[axis] <= section.to) focus(section)
            return
          }
          e.currentTarget.setPointerCapture(e.pointerId)
          preview(null)
          onSeek(point)
        }}
        onPointerMove={e => {
          const p = pointAt(e)
          if (e.currentTarget.hasPointerCapture(e.pointerId)) { if (p) onSeek(p) }
          else if (e.pointerType !== 'touch') preview(p)
        }}
        onPointerCancel={() => preview(null)} onBlur={() => preview(null)} onPointerLeave={() => preview(null)}
        onKeyDown={e => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
          e.preventDefault()
          const p = readPoint((value?.[axis] ?? 0) + span / 100 * (e.key === 'ArrowRight' ? 1 : -1))
          preview(null)
          if (p) onSeek(p)
        }}>
        <defs>
          {([graph.a, graph.b] as const).map((d, i) => <clipPath key={i} id={id + i}><path d={d + graph.floor}/></clipPath>)}
          {([red, green] as const).map((c, i) => <g key={c}>
            <clipPath id={id + 'clip' + i}><rect width={width} y={i ? zero : 0} height={Math.max(0, i ? height - zero : zero)}/></clipPath>
            <linearGradient id={id + 'fill' + i} x2="0" y1={i} y2={1 - i}>
              <stop stopColor={c} stopOpacity=".26"/><stop offset="1" stopColor={c} stopOpacity=".025"/>
            </linearGradient>
          </g>)}
        </defs>
        {visible.map(({ row, from, to }) => <rect key={row.s.name} x={edge(from)} width={edge(to) - edge(from)}
          y={top} height={bottom - top} fill={row === active?.row ? '#329aff20' : row.s.direction === '直道' ? '#ffffff06' : 'transparent'}/>)}
        {graph.ticks.map(({ y, label }, i) => <g key={i}>
          <line x1={left} x2={right} y1={y} y2={y} stroke="#ffffff14"/>
          <text x={left - 9} y={y + 4} textAnchor="end">{label}</text>
        </g>)}
        {Array.from({ length: ticks + 1 }, (_, i) => {
          const t = from + i * span / ticks
          return <g key={i}>
            <line x1={x(t)} x2={x(t)} y1={top} y2={bottom} stroke="#ffffff12" strokeDasharray="3 5"/>
            <text x={x(t)} y={height - 6} textAnchor={i === ticks ? 'end' : 'middle'}>{axis === 'timeA' ? t.toFixed(1) + ' s' : Math.round(t) + ' m'}</text>
          </g>
        })}
        <text x={left - 9} y={top - 7} textAnchor="end">{unitName}</text>
        <line x1={left} x2={right} y1={split} y2={split} stroke="#ffffff24"/>
        {!small && <text x={left - 9} y={split + 4} textAnchor="end">Δ s</text>}
        <line x1={left} x2={right} y1={zero} y2={zero} stroke="#ffffff61" strokeDasharray="5 4"/>
        {/* 曲线之上与另一条曲线之下的交集，交叉点无需拆分色块。 */}
        {[graph.a, graph.b].map((d, i) => <path key={i} d={d + 'L' + right + ',' + top + 'H' + left + 'Z'}
          clipPath={'url(#' + id + (1 - i) + ')'} fill={i ? blue : orange} opacity=".21"/>)}
        <path d={graph.a} fill="none" stroke={blue} strokeWidth="2" />
        <path d={graph.b} fill="none" stroke={orange} strokeWidth="2" />
        {graph.labels.map((l, i) => <text key={i} x={l.x} y={l.y} textAnchor="middle" style={{fill:l.color}} className="rp-note">{l.text}</text>)}
        {segmented ? visible.map(({ row, from, to }) => {
          const x1 = edge(from), w = edge(to) - x1, y = graph.dy(row.delta)
          return <g key={row.s.name}>
            <rect x={x1 + w * .1} width={w * .8} rx="3" fill={color(row.delta)} opacity={row === active?.row ? .98 : .73}
              y={Math.min(zero, y)} height={Math.max(1, Math.abs(zero - y))}/>
            {!small && w > 52 && <text className="rp-note" x={x1 + w / 2} y={y + (row.delta < 0 ? 12 : -5)} textAnchor="middle">{signed(row.delta, 3)}</text>}
          </g>
        }) : [red, green].map((c, i) => <g key={c} clipPath={'url(#' + id + 'clip' + i + ')'}>
          <path d={graph.area} fill={'url(#' + id + 'fill' + i + ')'}/>
          <path d={graph.delta} fill="none" stroke={c} strokeWidth="2" />
        </g>)}
        {hover && <line x1={x(position)} x2={x(position)} y1={top} y2={bottom} stroke="#fff7" strokeDasharray="4 4"/>}
        {value && px >= left - .01 && px <= right + .01 && <g stroke="#161619" strokeWidth="1.5">
          <line x1={px} x2={px} y1={top} y2={bottom} stroke="#ffffffbf" strokeWidth="1"/>
          <circle cx={px} cy={graph.sy(value.speedA)} r="4" fill={blue}/>
          <circle cx={px} cy={graph.sy(value.speedB)} r="4" fill={orange}/>
          {!segmented && <circle cx={px} cy={graph.dy(value.delta)} r="4" fill={color(value.delta)}/>}
        </g>}
      </svg>
      {!!rows.length && <div className="rp-sections" style={{height: top - 4}}>
        {visible.map(s => {
          const w = edge(s.to) - edge(s.from)
          return <button key={s.row.s.name} aria-pressed={active === s} title={s.row.s.name + ' ' + s.row.s.direction + ' · 点击放大'}
            aria-label={'放大 ' + s.row.s.name + ' ' + s.row.s.direction}
            style={{left:edge(s.from), width:Math.max(0, w - 1), fontSize:w < s.row.s.name.length * 8 + 2 ? 9 : 11}} onClick={() => focus(s)}>
            {w >= s.row.s.name.length * 6 + 1 ? s.row.s.name : ''}
          </button>
        })}
      </div>}
      {hover && <div className="rp-tip" style={{left: Math.max(3, Math.min(width - 119, px > width * .65 ? px - 127 : px + 12)), top: Math.max(top, split - 35)}}>
        <span>{analysis.alignment === 'position' ? '同位置用时' : '同进度用时'}</span>
        <span style={{color:blue}}>A　{arrivalA.toFixed(3)} s</span>
        <span style={{color:orange}}>B　{(arrivalA + hover.delta).toFixed(3)} s</span>
      </div>}
    </div>}
  </section>
}

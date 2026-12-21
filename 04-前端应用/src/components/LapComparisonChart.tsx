import { Icon } from '../mailang/Instruments'
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { analysisAt, type AnalysisPoint, type LapAnalysis } from '../telemetry/lapAnalysis'

interface Props {
  analysis: LapAnalysis
  cursor: AnalysisPoint | null
  sector?: { start: number; end: number }
  unit: 'kph' | 'mph'
  onSeekDistance: (distance: number) => void
}

export default function LapComparisonChart({ analysis, cursor, unit, sector, onSeekDistance }: Props) {
  const chart = useRef<SVGSVGElement>(null)
  useEffect(() => {
    const svg = chart.current
    if (!svg) return
    const resize = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      if (!width || !height) return
      setHover(null)
      // 抵消 viewBox 横纵缩放之差，刻度字体在宽屏上保持正常比例。
      svg.style.setProperty('--label-scale', String(1000 * height / (300 * width)))
      svg.style.setProperty('--label-size', (Math.min(12, width / 34) * 300 / height) + 'px')
    })
    resize.observe(svg)
    return () => resize.disconnect()
  }, [analysis])
  const [hover, setHover] = useState<number | null>(null)
  const [range, setRange] = useState<[number, number]>([0, analysis.lengthA])
  useEffect(() => { setRange([0, analysis.lengthA]); setHover(null) }, [analysis])
  // 缩放后从分段列表跳到远处时，平移窗口并保留当前倍率。
  const distance = cursor?.distance
  useEffect(() => {
    if (!sector || distance == null) return
    setRange(prev => {
      const width = prev[1] - prev[0]
      if (width >= analysis.lengthA || (distance >= prev[0] && distance <= prev[1])) return prev
      const start = Math.max(0, Math.min(analysis.lengthA - width, distance - width / 4))
      return [start, start + width]
    })
  }, [sector, distance, analysis.lengthA])
  const factor = unit === 'mph' ? .621371 : 1
  const label = unit === 'mph' ? 'mph' : 'km/h'
  const value = hover === null ? cursor : analysisAt(analysis, hover)
  const span = Math.max(1, range[1] - range[0])
  const x = (distance: number) => 58 + (distance - range[0]) / span * 914
  const graph = useMemo(() => {
    const points = analysis.points.filter(p => p.distance >= range[0] && p.distance <= range[1])
    const start = analysisAt(analysis, range[0]), end = analysisAt(analysis, range[1])
    if (start) points.unshift(start)
    if (end) points.push(end)
    let maxSpeed = 20, maxDelta = .2
    for (const p of points) {
      maxSpeed = Math.max(maxSpeed, p.speedA * factor, p.speedB * factor)
      maxDelta = Math.max(maxDelta, Math.abs(p.delta))
    }
    maxSpeed = Math.ceil(maxSpeed / 20) * 20
    maxDelta = Math.ceil(maxDelta * 5) / 5
    const sx = (p: AnalysisPoint) => 58 + (p.distance - range[0]) / Math.max(1, range[1] - range[0]) * 914
    const sy = (speed: number) => 134 - speed * factor / maxSpeed * 104
    const dy = (delta: number) => 216 - delta / maxDelta * 44
    const speedPath = (key: 'speedA' | 'speedB') => points.map((p, i) => `${i ? 'L' : 'M'}${sx(p).toFixed(2)},${sy(p[key]).toFixed(2)}`).join(' ')
    let positive = '', negative = ''
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i]
      const part = (px: number, py: number, qx: number, qy: number) => `M${px},${py}L${qx},${qy}`
      if ((a.delta >= 0) === (b.delta >= 0)) {
        if (b.delta >= 0) positive += part(sx(a), dy(a.delta), sx(b), dy(b.delta))
        else negative += part(sx(a), dy(a.delta), sx(b), dy(b.delta))
      } else {
        const crossing = sx(a) + (sx(b) - sx(a)) * (-a.delta / (b.delta - a.delta))
        const before = part(sx(a), dy(a.delta), crossing, 216)
        const after = part(crossing, 216, sx(b), dy(b.delta))
        positive += a.delta >= 0 ? before : after
        negative += a.delta < 0 ? before : after
      }
    }
    return { a: speedPath('speedA'), b: speedPath('speedB'), positive, negative, maxSpeed, maxDelta, sy, dy }
  }, [analysis, range, factor])

  function distanceFrom(event: PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    const coordinate = (event.clientX - box.left) / Math.max(1, box.width) * 1000
    return Math.max(range[0], Math.min(range[1], range[0] + (coordinate - 58) / 914 * span))
  }
  function zoom(multiplier: number) {
    const width = Math.min(analysis.lengthA, Math.max(analysis.lengthA / 16, span * multiplier))
    const center = Math.max(range[0], Math.min(range[1], value?.distance ?? (range[0] + range[1]) / 2))
    const start = Math.max(0, Math.min(analysis.lengthA - width, center - width / 2))
    setRange([start, start + width])
  }
  const crossX = value ? x(value.distance) : -1
  const visible = value && crossX >= 58 && crossX <= 972
  const edge = (t: number) => Math.max(58, Math.min(972, x(analysisAt(analysis, t, 'timeA')!.distance)))
  return <section className="compare-panel compare-graph" aria-label="速度与秒差分析">
    <div className="compare-panel-head">
      <h3 title="同位置用时差为 B − A，正值表示 B 更慢"><Icon name="chart" />速度与秒差</h3>
      {value && <div className="compare-readings">
        <span>{value.distance.toFixed(0)} m</span>
        <span className="compare-a">A <b>{(value.speedA * factor).toFixed(1)}</b> {label}</span>
        <span className="compare-b">B <b>{(value.speedB * factor).toFixed(1)}</b> {label}</span>
        <span>速度差 <b>{signed((value.speedB - value.speedA) * factor, 1)}</b> {label}</span>
        <strong style={{ color: value.delta > 0 ? '#ff6868' : '#52dfae' }}>{signed(value.delta, 3)} s</strong>
      </div>}
      <div className="flex items-center gap-1">
        <button type="button" className="compare-small-button" onClick={() => zoom(.5)} aria-label="放大当前分析区段" title="放大当前分析区段">＋</button>
        <button type="button" className="compare-small-button" onClick={() => zoom(2)} aria-label="缩小分析区段" title="缩小分析区段">－</button>
        <button type="button" className="compare-small-button" onClick={() => setRange([0, analysis.lengthA])}>全圈</button>
      </div>
    </div>
    {analysis.points.length ? <>
      <svg ref={chart} viewBox="0 0 1000 300" preserveAspectRatio="none" className="compare-chart" tabIndex={0} role="group" aria-label="速度与秒差图表，按 A 圈里程显示，左右键定位视频"
        onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); const d = distanceFrom(event); setHover(d); onSeekDistance(d) }}
        onPointerMove={event => { const d = distanceFrom(event); setHover(d); if (event.currentTarget.hasPointerCapture(event.pointerId)) onSeekDistance(d) }}
        onPointerUp={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId) }}
        onPointerCancel={() => setHover(null)} onBlur={() => setHover(null)} onPointerLeave={() => setHover(null)}
        onKeyDown={event => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); const d = Math.max(range[0], Math.min(range[1], (value?.distance ?? range[0]) + span / 100 * (event.key === 'ArrowRight' ? 1 : -1))); setHover(null); onSeekDistance(d) } }}>
        <defs>
          <linearGradient id="compare-area" x2="0" y2="1">
            <stop stopColor="#59b5ff" stopOpacity=".20" />
            <stop offset="1" stopColor="#59b5ff" stopOpacity="0" />
          </linearGradient>
        </defs>
        <rect x="58" y="24" width="914" height="116" fill="#1c1c1f" />
        <rect x="58" y="168" width="914" height="96" fill="#1c1c1f" />
        {sector && <rect x={edge(sector.start)} width={Math.max(0, edge(sector.end) - edge(sector.start))}
          y="24" height="240" fill="#439fff" opacity=".14" />}
        {[0, 1, 2, 3, 4, 5].map(i => <g key={i}>
          <line x1={58 + i / 5 * 914} x2={58 + i / 5 * 914} y1="24" y2="264" stroke="#ffffff15" strokeDasharray="3 5" />
          <text x={58 + i / 5 * 914} y="285" textAnchor={i === 5 ? "end" : "middle"} fill="#999" fontSize="11">{Math.round(range[0] + i / 5 * span)} m</text>
        </g>)}
        {[0, .5, 1].map(f => <g key={f}>
          <line x1="58" x2="972" y1={134 - f * 104} y2={134 - f * 104} stroke="#ffffff15" />
          <text x="48" y={138 - f * 104} textAnchor="end" fill="#999" fontSize="11">{Math.round(f * graph.maxSpeed)}</text>
        </g>)}
        <text x="58" y="15" fill="#aaa" fontSize="11">速度 ({label})</text>
        <text x="58" y="158" fill="#aaa" fontSize="11">秒差 (s) · B − A</text>
        <line x1="58" x2="972" y1="216" y2="216" stroke="#888" strokeDasharray="5 4" />
        {[-1, 0, 1].map(f => <text key={f} x="48" y={220 - f * 44} textAnchor="end" fill="#999" fontSize="11">{signed(f * graph.maxDelta, 1)}</text>)}
        <path d={graph.a + ' L972,134 L58,134 Z'} fill="url(#compare-area)" />
        <path d={graph.a} fill="none" stroke="#59b5ff" strokeWidth="1.65" vectorEffect="non-scaling-stroke" />
        <path d={graph.b} fill="none" stroke="#fb923c" strokeWidth="1.65" vectorEffect="non-scaling-stroke" />
        <path d={graph.positive} fill="none" stroke="#f87171" strokeWidth="1.65" vectorEffect="non-scaling-stroke" />
        <path d={graph.negative} fill="none" stroke="#6ee7b7" strokeWidth="1.65" vectorEffect="non-scaling-stroke" />
        {hover !== null && cursor && cursor.distance >= range[0] && cursor.distance <= range[1] &&
          <line x1={x(cursor.distance)} x2={x(cursor.distance)} y1="24" y2="264" stroke="#fb923c" strokeDasharray="5 3"/>}
        {visible && value && <g>
          <line x1={crossX} x2={crossX} y1="24" y2="264" stroke="#eee" strokeWidth="1" />
          <circle cx={crossX} cy={graph.sy(value.speedA)} r="4" fill="#59b5ff" stroke="#181818" />
          <circle cx={crossX} cy={graph.sy(value.speedB)} r="4" fill="#fb923c" stroke="#181818" />
          <circle cx={crossX} cy={graph.dy(value.delta)} r="4" fill={value.delta >= 0 ? '#f87171' : '#6ee7b7'} />
        </g>}
      </svg>
      {hover !== null && value && <div className="compare-tip" style={{left: crossX > 500 ? '21%' : 'auto', right: crossX > 500 ? 'auto' : '10%'}}>
        <span className="compare-a">A　{value.timeA.toFixed(3)} s</span>
        <span className="compare-b">B　{value.timeB.toFixed(3)} s</span>
      </div>}
    </> : <p className="p-5 text-sm text-amber-300">{analysis.warning}</p>}
  </section>
}

export function signed(value: number, digits: number) {
  const rounded = Number(value.toFixed(digits))
  return `${rounded > 0 ? '+' : ''}${rounded.toFixed(digits)}`
}

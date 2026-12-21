import { useEffect, useMemo, useRef, useState } from 'react'
import type { VideoSector } from '../tracks/videoSectors'

type Props = {
  rows: VideoSector[]
  active: VideoSector
  source: string
  unit: 'kph' | 'mph'
  jump: (time: number) => void
}

export function SectorPanel({ rows, active, source, unit, jump }: Props) {
  const [sorted, setSorted] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const ordered = useMemo(() => sorted
    ? [...rows].sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)) : rows, [rows, sorted])
  const max = Math.max(.001, ...rows.map(r => Math.abs(r.delta)))
  useEffect(() => {
    const box = list.current
    const item = box?.querySelector<HTMLElement>('[aria-current=true]')
    if (!box || !item) return
    if (item.offsetTop < box.scrollTop) box.scrollTop = item.offsetTop
    else if (item.offsetTop + item.offsetHeight > box.scrollTop + box.clientHeight)
      box.scrollTop = item.offsetTop + item.offsetHeight - box.clientHeight
  }, [active, sorted])
  const speed = (v: number) => (v * (unit === 'mph' ? .621371 : 1)).toFixed(1)
  return <section className="compare-panel video-sectors" aria-label="分段复盘">
    <div className="compare-panel-head">
      <h3>分段复盘</h3>
      <span title={source}>{source}</span>
      <button aria-pressed={sorted} onClick={() => setSorted(!sorted)}>{sorted ? '赛道顺序' : '按差值排序'}</button>
    </div>
    <div className="sector-columns sector-labels">
      <span>路段</span><span className="compare-a">A 秒</span><span className="compare-b">B 秒</span><span>B 相对 A</span>
    </div>
    <div className="sector-list" ref={list}>
      {ordered.map(r => {
        const gain = Math.abs(r.delta) < .0005 ? '相同' : r.delta < 0 ? '快' : '慢'
        return <button key={r.s.name} className="sector-columns" aria-current={r === active}
          onClick={() => jump(r.start)} data-gain={gain}>
          <span><b>{r.s.name}</b> {r.s.direction}</span>
          <span>{r.a.time.toFixed(3)}</span>
          <span>{r.b.time.toFixed(3)}</span>
          <strong>
            <i style={{ width: Math.abs(r.delta) / max * 100 + '%' }}/>
            {gain}{gain !== '相同' && ' ' + Math.abs(r.delta).toFixed(3)}
          </strong>
        </button>
      })}
    </div>
    <div className="sector-speed">
      <strong>{active.s.name} · {unit === 'mph' ? 'mph' : 'km/h'}</strong>
      {([['entry', '入弯'], ['min', '最低'], ['exit', '出弯']] as const).map(([key, title]) =>
        <span key={key}>{active.s.direction === '直道' ? ({entry: '段首', min: '最低', exit: '段尾'})[key] : title}
          <b className="compare-a">{speed(active.a[key])}</b>
          <b className="compare-b">{speed(active.b[key])}</b>
        </span>)}
    </div>
  </section>
}

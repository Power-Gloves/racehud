import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import type { useTelemetry } from '../hooks/useTelemetry'
import { gatePath } from '../telemetry/gatePath'
import { prepareTelemetry } from '../telemetry/prepare'
import { detectGate } from '../telemetry/autoLap'
import { Icon } from '../mailang/Instruments'
import './gate.css'

export type GateProps = {
  source: NonNullable<ReturnType<typeof useTelemetry>['gateSource']>
  time: number
  pause: () => void
  apply: (position: number | null, file: boolean) => void
}
const mode = (file: boolean, manual: boolean, device: boolean) =>
  file ? '文件' : manual ? '手动' : device ? '设备' : '自动'

export default function GatePicker(props: GateProps) {
  const { source, pause } = props
  const [open, setOpen] = useState(false)
  return <div>
    <button className="gate-entry" disabled={!source.prepared.finishLine}
      onClick={() => { pause(); setOpen(true) }} aria-haspopup="dialog">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M3 3h2v18H3zM6 3h15v12H6zM6 3v4h5V3zm10 0v4h5V3zm-5 4v4h5V7zm-5 4v4h5v-4zm10 0v4h5v-4z" fillRule="evenodd"/>
      </svg>
      <strong>起跑线</strong>
      <span>{mode(source.fileLine, source.autoLapPos != null, source.prepared.useDevice)} · {source.prepared.crossings} 次过线</span>
      <b>调整 ›</b>
    </button>
    {open && <GateDialog {...props} close={() => setOpen(false)} />}
  </div>
}

function GateDialog({ source, time, apply, close }: GateProps & { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  const { raw } = source
  const map = useMemo(() => gatePath(raw.samples), [raw])
  const [draft, setDraft] = useState({ pos: source.autoLapPos, file: source.fileLine })
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null)
  const unchanged = draft.pos === source.autoLapPos && draft.file === source.fileLine
  const preview = useMemo(() => {
    if (unchanged) return source.prepared
    if (draft.pos === null && !draft.file) return prepareTelemetry(raw, null)
    const info = detectGate(raw.samples, {
      trackPosition: draft.pos, fileLine: draft.file ? raw.meta.fileLine : undefined,
    })
    return { ...info, crossings: info.crossings.length, useDevice: false }
  }, [source, unchanged, raw, draft])
  const line = preview.finishLine!
  const a = map.point(line.a), b = map.point(line.b)
  const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2
  const index = draft.file ? map.nearest(x, y) : preview.refIndex
  const distance = map.distance(index)
  const [anchor, setAnchor] = useState<number | null>(null)
  const center = anchor ?? distance
  const low = Math.max(0, Math.min(center - 15, distance))
  const high = Math.min(map.length, Math.max(center + 15, distance))
  const width = zoom ? 76 : map.width
  const unit = width / 620
  const ahead = distance + 32 * unit
  const arrow = ahead < map.length ? ahead : distance - 32 * unit
  const tip = map.pointAtDistance(arrow)
  const tail = map.pointAtDistance(arrow - 5 * unit)
  const angle = Math.atan2(tip.y - tail.y, tip.x - tail.x) * 180 / Math.PI
  const view = [(zoom ?? map).x - width / 2, (zoom ?? map).y - width / 4, width, width / 2]
  const offset = distance - center
  const samples = raw.samples.slice(Math.max(0, Math.floor(index) - 5), Math.floor(index) + 7)
  useEffect(() => {
    if (zoom && (Math.abs(zoom.x - x) > 28 || Math.abs(zoom.y - y) > 12)) setZoom({ x, y })
  }, [zoom, x, y])
  function select(i: number) {
    setDraft({ pos: i / map.last, file: false })
    setAnchor(null)
  }
  function move(m: number) {
    setDraft({ pos: map.atDistance(m) / map.last, file: false })
    setAnchor(center)
  }
  function pick(e: PointerEvent<SVGSVGElement>) {
    const svg = e.currentTarget
    if (e.type === 'pointerdown') svg.setPointerCapture(e.pointerId)
    else if (!svg.hasPointerCapture(e.pointerId)) return
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM()!.inverse())
    select(map.nearest(p.x, p.y))
  }
  const inRange = time >= raw.meta.startTime && time <= raw.meta.endTime
  return <dialog ref={dialog} className="gate-dialog" aria-label="调整起跑线" onCancel={close}>
    <header>
      <strong>调整起跑线</strong>
      <span>{mode(draft.file, draft.pos != null, preview.useDevice)} · {preview.crossings} 次过线</span>
      <button onClick={close} aria-label="关闭">×</button>
    </header>
    <div className="gate-map">
      <svg viewBox={view.join(' ')} aria-label="点选轨迹设置起跑线" onPointerDown={pick} onPointerMove={pick}>
        <path d={map.path} fill="none" stroke="#7ebeff" strokeWidth={unit * 2.6} strokeLinejoin="round"/>
        {zoom && samples.map((s, i) => {
          const p = map.point(s)
          return <circle key={i} cx={p.x} cy={p.y} r={3*unit} fill="#fff" stroke="#1572b2" strokeWidth={unit}/>
        })}
        {(tip.x !== tail.x || tip.y !== tail.y) &&
          <path transform={`translate(${tip.x} ${tip.y}) rotate(${angle}) scale(${unit})`}
            d="M9 0L-7 7L-4 0L-7 -7Z" fill="#fff" stroke="#165c96" strokeWidth="1.5" strokeLinejoin="round">
            <title>行驶方向</title>
          </path>}
        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#10141c" strokeWidth={7*unit}/>
        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#ff625b" strokeWidth={4*unit} strokeLinecap="round"/>
        <circle cx={x} cy={y} r={6*unit} stroke="#fff" strokeWidth={2*unit} fill="#ff4941"/>
      </svg>
      <button aria-pressed={!!zoom} onClick={() => setZoom(zoom ? null : { x, y })}><Icon name={zoom ? 'restore' : 'expand'}/>{zoom ? '全图' : '放大'}</button>
    </div>
    <div className="gate-controls">
      <div className="gate-row">
        <button disabled={!inRange} onClick={() => select(map.atTime(time))}><Icon name="target"/>当前位置设线</button>
        {raw.meta.fileLine && <button onClick={() => { setAnchor(null); setDraft({pos:null,file:true}) }}>文件起跑线</button>}
        <output>{(offset >= 0 ? '+' : '') + offset.toFixed(2)} m</output>
      </div>
      <input type="range" aria-label="起跑线位置" min={low} max={high} step="any" value={distance}
        onChange={e => move(+e.target.value)} onKeyDown={e => {
          if (!['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown'].includes(e.key)) return
          e.preventDefault()
          move(distance + (e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 0.1 : -0.1))
        }}/>
      <div className="gate-steps">
        {[-1, -0.1, 0.1, 1].map(d =>
          <button key={d} disabled={d < 0 ? distance <= 0 : distance >= map.length}
            onClick={() => move(distance + d)}>{d > 0 ? '+' : '−'}{Math.abs(d)} m</button>)}
      </div>
    </div>
    <footer>
      <button onClick={() => { setAnchor(null); setDraft({pos:null,file:false}) }}>恢复默认</button>
      {preview.crossings < 2 && <span>未形成完整圈</span>}
      <button onClick={close}>取消</button>
      <button className="gate-apply" disabled={unchanged} onClick={() => { apply(draft.pos, draft.file); close() }}>应用</button>
    </footer>
  </dialog>
}

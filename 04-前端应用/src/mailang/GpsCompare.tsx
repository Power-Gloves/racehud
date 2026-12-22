import { autoLayout, knownLayout } from '../tracks/autoLayout'
import { gpsPair } from '../tracks/gpsPair'
import { prepareTelemetry } from '../telemetry/prepare'
import LapCompare from '../components/LapCompare'
import { useEffect, useRef, useState } from 'react'
import { ModeHeader } from '../components/ModeHeader'
import { pickerAccept } from '../components/pickerAccept'
import { parseTelemetryFile } from '../telemetry'
import { catalog } from '../tracks/catalog'
import { stored } from '../tracks/library'
import { best, driverLaps, gpsOnly, validRuns, zero } from '../tracks/sessions'
import { useLook, type Look } from './Appearance'
import { Icon } from './Instruments'
import { Duel } from './Duel'
import models from './karts.json'
import './studio.css'
import './gps-compare.css'

async function prepare(files: File[], smoothing: Look['smoothing']) {
  const drivers = await Promise.all(
    files.map(async (file, i) => {
      try {
        const raw = await parseTelemetryFile(file)
        const { samples, meta } = raw.samples.some(p => (p.lapNum ?? 0) > 0)
          ? raw : prepareTelemetry(raw, null, !!raw.meta.fileLine).data
        if (samples.length < 2) throw Error('缺少有效 GPS 采样')
        return {
          ...zero,
          id: i ? 'second' : 'base',
          name: i ? '车手 2' : '车手 1',
          samples,
          duration: 0,
          relativeTime: meta.relativeTime,
          useTrackGate: meta.deltaSource === 'gps' && !meta.fileLine,
        }
      } catch (err) {
        throw Error(
          (i ? 'B' : 'A') + ' · ' + file.name + '　' + (err instanceof Error ? err.message : '日志读取失败'),
        )
      }
    }),
  )
  const [a, b] = drivers
  const layouts = [...catalog, ...stored().map((s) => s.layout)]
  const items = gpsOnly(a.samples, layouts, a.useTrackGate).filter((item) => item.lap.lapNum > 0)
  if (!items.length) throw Error('A 未找到完整圈，请检查赛道库和过线次数。')
  const layout = knownLayout(items, layouts) ?? await autoLayout(a.samples, items)
  if (!layout) {
    const flat = gpsPair(items, b && gpsOnly(b.samples, layouts, b.useTrackGate))
    if (!flat) throw Error(b ? '两份日志无法对齐，请检查赛道、方向、计时线和完整圈。' : '未匹配三维赛道，二维对比需要两个同向完整圈。')
    return { kind: 'flat' as const, flat, samples: a.samples }
  }
  const runs = validRuns(items, layout, smoothing, a)
  if (!runs.length) throw Error('A 没有定位连续的有效圈，请更换日志。')
  const ref = best(runs)
  const groups = [{ driver: a, runs }]
  if (b) {
    const other = validRuns(driverLaps(b, layout, ref.axis.origin), layout, smoothing, b, ref.axis)
    if (!other.length)
      throw Error('B 未找到与 A 可对比的完整圈。请检查是否同一赛道、布局和方向，以及是否有两次完整过线。')
    groups.push({ driver: b, runs: other })
  } else if (runs.length < 2) throw Error('A 只有一个有效圈，请再选择一份 GPS 日志。')
  return { kind: 'scene' as const, layout, first: ref.item, items, initialGroups: groups }
}

type Props = { files: File[]; work: () => void; track: () => void }
export default function GpsCompare({ files, work, track }: Props) {
  const [look] = useLook()
  const [pair, setPair] = useState(files)
  const [ready, setReady] = useState<Awaited<ReturnType<typeof prepare>>>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const picker = useRef<HTMLInputElement>(null)
  const slot = useRef<number>()
  const started = useRef(false)
  async function compare(next: File[]) {
    setError('')
    setBusy(true)
    try {
      setReady(await prepare(next, look.smoothing))
    } catch (e) {
      setError(e instanceof Error ? e.message : '日志读取失败，请重新选择')
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    if (files.length && !started.current) {
      started.current = true
      void compare(files)
    }
  }, [files])
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape' && !e.repeat && !e.defaultPrevented && !e.isComposing) {
        if (ready?.kind === 'flat') return
        if (ready) setReady(undefined)
        else work()
      }
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [ready, work])
  function add(list: FileList, index?: number) {
    if (busy || !list.length) return
    const next = Array.from(list)
    if (next.length > 2 || next.some((f) => !/\.(dlap|vbo)$/i.test(f.name))) {
      setError('请选择一至两份 DLAP 或 VBO 日志。')
      return
    }
    if (next.length === 1) {
      const copy = pair.slice()
      copy[index ?? (pair[0] ? 1 : 0)] = next[0]
      setPair(copy)
      setError('')
    } else {
      setPair(next)
      void compare(next)
    }
  }
  function select(index?: number) {
    slot.current = index
    picker.current?.click()
  }
  if (ready?.kind === 'flat') return <LapCompare laps={ready.flat.laps} otherLaps={ready.flat.second}
    initialLap={ready.flat.anchor} samples={ready.samples} unit="kph" onClose={work} onTrack={track} />
  if (ready) return <Duel {...ready} look={look} models={models} work={work} back={track} />
  return (
    <section
      className="ml-studio gps-entry"
      aria-label="GPS 对比分析"
      onDragEnter={(e) => e.stopPropagation()}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        e.stopPropagation()
        add(e.dataTransfer.files)
      }}
    >
      <ModeHeader active="compare" context={<span>GPS 对比</span>} work={work} track={track} />
      <div className="gps-body">
        <div className="gps-card">
          <h2>对比 GPS 日志</h2>
          <p>拖入两份同一赛道的 DLAP 或 VBO 日志，无需视频。也可以用一份日志对比两圈。</p>
          <input
            hidden
            type="file"
            multiple
            ref={picker}
            accept={pickerAccept('.dlap,.vbo')}
            aria-label="选择对比日志"
            onChange={(e) => {
              if (e.target.files) add(e.target.files, slot.current)
              e.target.value = ''
            }}
          />
          {['A', 'B'].map((key, i) => (
            <button key={key} className="gps-slot" disabled={busy} onClick={() => select(i)}>
              <b>{key}</b>
              <span title={pair[i]?.name}>{pair[i]?.name ?? (i ? '对比日志' : '参考日志')}</span>
              <small>{pair[i] ? '更换' : '+ 选择'}</small>
            </button>
          ))}
          {error && <output role="alert">{error}</output>}
          <footer>
            {pair[0] || pair[1] ? (
              <button
                disabled={busy}
                onClick={() => {
                  setPair([])
                  setError('')
                }}
              >
                清空选择
              </button>
            ) : (
              <button disabled={busy} onClick={() => select()}>
                <Icon name="folder" />
                选择日志
              </button>
            )}
            <button className="gps-go" disabled={busy || !pair[0]} onClick={() => compare(pair)}>
              {busy ? '正在匹配赛道…' : '开始对比'}
            </button>
          </footer>
        </div>
      </div>
    </section>
  )
}

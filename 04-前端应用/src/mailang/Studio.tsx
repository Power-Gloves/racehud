import { Library } from './Library'
import { stored } from '../tracks/library'
import type { Layout } from '../tracks/sessions'
import { gpsOnly } from '../tracks/sessions'
import { Duel } from './Duel'
import type { Sample } from '../types'
import { registerLaps } from './registration'
import { Icon, MiniMap, GPlot } from './Instruments'
import { kits, type Model } from './showroom'
import builtInModels from './karts.json'
import { Appearance, useLook } from './Appearance'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { ComparableLap } from '../telemetry/lapCompare'
import { getComparableLaps, replayEntry } from '../telemetry/lapCompare'
import { deriveLaps, interpolateSampleAt } from '../telemetry/laps'
import { parseDlap } from '../telemetry/dlap'
import { createTrack, type Mode } from './scene'
import { identify, catalog } from '../tracks/catalog'
import { isChiyuan } from '../tracks/chiyuan'
import { sessionTranslation } from './chiyuanCalibration'
import { prepareReplay } from './replay'
import './studio.css'

type Props = {
  initialVideoSec?: number
  onLog?: (file: File) => Promise<void>
  logError?: string | null
  samples?: Sample[]
  videoDuration?: number
  relativeTime?: boolean
  useTrackGate?: boolean
  laps: ComparableLap[]
  url?: string
  onClose: (videoSec?: number) => void
}
const clock = (s: number) =>
  Math.floor(Math.round(s * 1000) / 60000) +
  ':' +
  ((Math.round(s * 1000) % 60000) / 1000).toFixed(3).padStart(6, '0')
const modes: Mode[] = ['全景', '俯视', '跟车']
function Graph({
  item,
  progress,
  seek,
}: {
  item: ComparableLap
  progress: number
  seek: (f: number) => void
}) {
  const lines = useMemo(() => {
    const { samples, lap } = item
    const scale = samples.reduce((v, s) => Math.max(v, s.speed), 65)
    // 长日志只压缩图表绘制，回放与分圈保留原始采样。
    const stride = Math.ceil(samples.length / 6000)
    const visible = samples.flatMap((_, j) =>
      j % stride === 0 || j === samples.length - 1 ? [j] : [],
    )
    return ['speed', 'gLat', 'gLong'].map((k, i) =>
      visible
        .map((j) => {
          const s = samples[j]
          const x = (1000 * (s.t - lap.startT)) / (lap.endT - lap.startT)
          // GPS-derived G is noisy. Smooth the plotted trace over five samples only.
          const window = samples.slice(Math.max(0, j - 2), j + 3)
          const g =
            window.reduce(
              (sum, p) => sum + (k === 'gLat' ? p.gLat : p.gLong),
              0,
            ) / window.length
          const y = i
            ? i * 36 + 25 - Math.min(1.5, Math.max(-1.5, g)) * 10
            : 42 - (40 * s.speed) / scale
          return (j ? 'L' : 'M') + x.toFixed(2) + ' ' + y.toFixed(2)
        })
        .join(''),
    )
  }, [item])
  function scrub(e: React.PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    seek(Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)))
  }
  return (
    <div
      className="ml-chart"
      title="G 值由 GPS 推算，曲线采用五点移动平均，仪表显示原始插值"
    >
      <div>
        <span>速度</span>
        <span>横向 G</span>
        <span>纵向 G</span>
      </div>
      <div
        className="ml-plot"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          scrub(e)
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) scrub(e)
        }}
      >
        <svg viewBox="0 0 1000 116" preserveAspectRatio="none">
          <defs>
            <linearGradient id="ml-fill" x2="0" y2="1">
              <stop stopColor="#58a8ff" stopOpacity=".22" />
              <stop offset="1" stopColor="#58a8ff" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={lines[0] + ' L1000 43 H0 Z'} fill="url(#ml-fill)" />
          <path
            d="M0 61H1000 M0 97H1000"
            stroke="#434347"
            strokeDasharray="3 4"
          />
          {lines.map((d, i) => (
            <path
              key={i}
              d={d}
              stroke={['#58a8ff', '#f8d771', '#6fdbb0'][i]}
              fill="none"
              vectorEffect="non-scaling-stroke"
              strokeWidth="1.5"
            />
          ))}
        </svg>
        <i style={{ left: progress * 100 + '%' }} />
        <footer>
          {Array.from({ length: 11 }, (_, i) => (
            <span key={i}>{((item.lap.lapTime * i) / 10).toFixed(1)}s</span>
          ))}
        </footer>
      </div>
    </div>
  )
}

export default function Studio({
  initialVideoSec,
  onLog,
  logError,
  samples,
  laps,
  url,
  onClose,
  videoDuration,
  relativeTime,
  useTrackGate,
}: Props) {
  const host = useRef<HTMLDivElement>(null),
    video = useRef<HTMLVideoElement>(null)
  const engine = useRef<ReturnType<typeof createTrack>>()
  const [mode, setMode] = useState<Mode>('全景'),
    [settingsOpen, setSettingsOpen] = useState(false)
  const [list, setList] = useState(stored),
    [library, open] = useState(false),
    [preferred, prefer] = useState<Layout>()
  const layouts = useMemo(
    () => [...catalog, ...list.map((e) => e.layout)],
    [list],
  )
  const allowed = useMemo(
    () => !preferred ? layouts : isChiyuan(preferred.track)
      ? layouts.filter(l => isChiyuan(l.track)) : [preferred],
    [preferred, layouts],
  )
  const [dual, setDual] = useState(false)
  const [showVideo, setShowVideo] = useState(true)
  const [chart, setChart] = useState(true)
  const [mini, setMini] = useState(true)
  const [focus, setFocus] = useState(false)
  const [muted, setMuted] = useState(false)
  const [look, setLook] = useLook()
  const [models, setModels] = useState<Model[]>(builtInModels)
  const [modelStatus, setModelStatus] = useState('')
  useEffect(() => {
    if (location.host !== '127.0.0.1:5186') return
    const ctl = new AbortController()
    fetch('/__mailang/catalog', { signal: ctl.signal })
      .then((r) => r.json())
      .then((list) => {
        if (!Array.isArray(list) || ctl.signal.aborted) return
        const extra = list
          .filter((m: Model) => !builtInModels.some((b) => b.key === m.key))
          .map((m: Model) => ({ ...m, local: true }))
        setModels([...extra, ...builtInModels])
      })
      .catch(() => {})
    return () => ctl.abort()
  }, [])
  const openRef = useRef(settingsOpen)
  openRef.current = settingsOpen
  const [error, setError] = useState(''),
    [gpuError, setGpuError] = useState(false)
  const [demoRelative, setDemoRelative] = useState(false)
  const [rawDemo, setRawDemo] = useState<Sample[]>()
  const [demo, setDemo] = useState<ComparableLap[]>()
  const [entry] = useState(() => replayEntry(laps, initialVideoSec))
  const [selected, choose] = useState<number | undefined>(entry?.item.lap.lapNum),
    [elapsed, setTime] = useState(entry?.elapsed ?? 0)
  const previousItem = useRef<ComparableLap>()
  const [playing, setPlaying] = useState(false),
    [rate, setRate] = useState(1)
  const local =
    (import.meta as ImportMeta & { env: { DEV: boolean } }).env.DEV &&
    location.hash === '#mailang-local' &&
    !samples?.length &&
    !url
  useEffect(() => {
    if (!local) return
    const ctl = new AbortController()
    fetch('/__mailang/log', { signal: ctl.signal })
      .then((r) => r.arrayBuffer())
      .then(parseDlap)
      .then((raw) => {
        if (ctl.signal.aborted) return
        const items = getComparableLaps(
          raw.samples,
          deriveLaps(raw.samples).laps,
          2070.084,
          raw.meta.startTime,
          0,
          257910,
        )
        if (!items.length) throw Error()
        setDemoRelative(!!raw.meta.relativeTime)
        setRawDemo(raw.samples)
        setDemo(items)
        if (new URLSearchParams(location.search).get('duel') === '1')
          setDual(true)
      })
      .catch(() => {
        if (!ctl.signal.aborted)
          setError('本地素材未连接，请返回主界面导入麦浪视频和日志。')
      })
    return () => ctl.abort()
  }, [local])
  const src = demo ? '/__mailang/video' : url
  const items = useMemo(
    () =>
      demo ??
      (!url && samples ? gpsOnly(samples, allowed, useTrackGate) : laps),
    [demo, url, samples, laps, allowed, useTrackGate],
  )
  const item =
    items.find((l) => l.lap.lapNum === selected) ??
    items.find((l) => l.lap.isBest) ??
    items[0]
  const layout = useMemo(
    () =>
      item
        ? identify(
            item.samples,
            preferred && !item.lap.lapNum ? [preferred] : allowed,
            undefined,
            !!preferred && !item.lap.lapNum,
          )
        : samples?.length
          ? identify(samples, allowed)
          : local
            ? catalog[0]
            : preferred,
    [item, samples, allowed, preferred, local],
  )
  const picking = !local && !samples?.length && !preferred
  useEffect(() => {
    if (picking) open(false)
  }, [picking])
  const [reading, setReading] = useState(false)
  async function importLog(file: File) {
    if (!onLog || reading) return
    setReading(true)
    try {
      await onLog(file)
    } finally {
      setReading(false)
    }
  }
  useEffect(() => {
    if (!library) return
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        open(false)
      }
    }
    window.addEventListener('keydown', esc, true)
    return () => window.removeEventListener('keydown', esc, true)
  }, [library])
  const legacy = layout?.track.id === 'mailang'
  const shift = useMemo(
    () =>
      item && legacy && look.align
        ? registerLaps(items).get(item.samples)
        : undefined,
    [item, items, legacy, look.align],
  )
  const translation = useMemo(
    () => layout && samples ? sessionTranslation(samples, layout, item?.lap) : undefined,
    [layout, samples, item],
  )
  const replay = useMemo(
    () =>
      item && layout
        ? prepareReplay(item.samples, layout, shift,
            translation ? { deviceId: 'gps', vehicleId: 'primary', translation } : undefined,
          )
        : undefined,
    [item, layout, shift, translation],
  )
  const path = useMemo(
    () => replay?.path(look.smoothing),
    [replay, look.smoothing],
  )
  const duration = item?.lap.lapTime ?? 1
  const t = (item?.lap.startT ?? 0) + 1000 * elapsed
  const sample = item && interpolateSampleAt(item.samples, t)
  useEffect(() => {
    try {
      setGpuError(false)
      if (layout && !dual)
        engine.current = createTrack(
          host.current!,
          setModelStatus,
          layout.track,
        )
    } catch {
      setGpuError(true)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (dual) setDual(false)
        else if (openRef.current) setSettingsOpen(false)
        else onClose(video.current?.currentTime)
      }
    }
    window.addEventListener('keydown', escape)
    return () => {
      engine.current?.dispose()
      engine.current = undefined
      window.removeEventListener('keydown', escape)
    }
  }, [layout, dual])
  useEffect(() => {
    const kit = look.kit ?? 3
    void engine.current?.select(
      models.find((m) => m.key === look.model),
      Number.isInteger(kit) && kits[kit] ? kit : 3,
    )
  }, [models, look.model, look.kit, layout, dual])
  useEffect(() => {
    engine.current?.view(mode)
  }, [mode, layout, dual])
  useEffect(() => {
    if (item && path) engine.current?.frame(item.samples, t, look, path)
  }, [item, t, mode, look, path, dual])
  function seek(f: number) {
    const v = video.current
    if (!item) return
    if (v) v.currentTime = item.videoStartSec + duration * f
    setTime(duration * f)
  }
  useEffect(() => {
    const v = video.current
    if (!v || !item) return
    v.pause()
    v.playbackRate = rate
    const resume = previousItem.current === item || (!previousItem.current && item === entry?.item)
    previousItem.current = item
    seek(resume ? elapsed / duration : 0)
    let id = 0
    function tick() {
      if (!v) return
      if (v.currentTime >= item.videoEndSec) {
        v.pause()
        if (v.currentTime > item.videoEndSec + 0.001)
          v.currentTime = item.videoEndSec
        setTime(duration)
      } else setTime(Math.max(0, v.currentTime - item.videoStartSec))
      if (!v.paused) id = requestAnimationFrame(tick)
    }
    const start = () => {
      cancelAnimationFrame(id)
      tick()
    }
    v.addEventListener('play', start)
    return () => {
      cancelAnimationFrame(id)
      v.removeEventListener('play', start)
      v.pause()
    }
  }, [item, dual])
  useEffect(() => {
    if (!src) {
      setPlaying(false)
      setTime(0)
    }
  }, [src, item, dual])
  useEffect(() => {
    if (src || !playing || dual || !item) return
    if (elapsed >= duration) {
      setPlaying(false)
      return
    }
    let last = performance.now(),
      id = 0
    function tick(now: number) {
      const dt = Math.min(0.25, Math.max(0, (now - last) / 1000))
      last = now
      setTime((t) => Math.min(duration, t + dt * rate))
      id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [src, playing, rate, dual, item, elapsed >= duration])
  function toggle() {
    const v = video.current
    if (!src) {
      if (elapsed >= duration) setTime(0)
      setPlaying(!playing)
      return
    }
    if (!v) return
    if (!v.paused) return v.pause()
    if (elapsed >= duration - 0.001) seek(0)
    v.play().catch(() => setError('无法播放，请检查视频编码。'))
  }
  const playback = useRef(toggle)
  useEffect(() => { playback.current = toggle })
  useEffect(() => {
    if (!item || dual || library || settingsOpen) return
    function space(e: KeyboardEvent) {
      if (e.code !== 'Space' || e.defaultPrevented || e.isComposing ||
          e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return
      const el = e.target
      if (el instanceof HTMLElement && (el.isContentEditable ||
          el.closest('select, textarea, input:not([type="range"]), [role="textbox"]'))) return
      e.preventDefault()
      if (!e.repeat) playback.current()
    }
    window.addEventListener('keydown', space)
    return () => window.removeEventListener('keydown', space)
  }, [item, dual, library, settingsOpen])
  function changeRate(n: number) {
    setRate(n)
    if (video.current) video.current.playbackRate = n
  }
  const chooser = (
    <Library
      list={list}
      active={layout}
      best={items.find(i=>i.lap.isBest)?.lap.lapTime}
      layouts={layouts}
      picking={picking}
      hasGps={!!samples?.length || !!demo}
      onLog={picking && onLog ? importLog : undefined}
      reading={reading}
      error={logError}
      change={(entries, sel) => {
        setList(entries)
        prefer(sel)
        setSettingsOpen(false)
        setFocus(false)
        choose(undefined)
      }}
      close={picking ? () => onClose() : () => open(false)}
    />
  )
  if (picking)
    return (
      <section
        className="ml-studio"
        onDragEnter={(e) => e.stopPropagation()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          e.stopPropagation()
          const file = Array.from(e.dataTransfer.files).find((f) =>
            /\.(dlap|vbo)$/i.test(f.name),
          )
          if (file) void importLog(file)
        }}
      >
        {chooser}
      </section>
    )
  if (dual && item && layout)
    return (
      <Duel
        relativeTime={demo ? demoRelative : relativeTime}
        raw={rawDemo ?? samples}
        videoDuration={demo ? 2070.084 : videoDuration}
        items={items}
        first={item}
        layout={layout}
        src={src}
        look={look}
        models={models}
        back={() => setDual(false)}
      />
    )
  const lapIndex = items.indexOf(item)
  const sideVisible = !layout || (showVideo && !focus)
  const graphVisible = chart && (!layout || !focus)
  return (
    <section
      className="ml-studio"
      role="dialog"
      aria-label="赛道设计"
      onDrop={(e) => {
        e.stopPropagation()
        e.preventDefault()
      }}
      onDragEnter={(e) => e.stopPropagation()}
      onDragOver={(e) => {
        e.stopPropagation()
        e.preventDefault()
      }}
    >
      <header className="ml-bar">
        <div>
          <button aria-label="返回工作台" title="返回工作台" onClick={() => onClose(video.current?.currentTime)}>
            <Icon name="back" />
          </button>
          <h1>{layout?.track.name ?? '未匹配赛道'}</h1>
          <small>
            {layout
              ? item
                ? '赛道复盘'
                : '场地预览'
              : preferred
                ? '所选赛道与 GPS 不匹配'
                : src
                  ? '仅视频与遥测'
                  : '仅遥测'}
          </small>
        </div>
        <div className="ml-layout">
          <button
            disabled={!layout}
            aria-pressed={mini}
            onClick={() => setMini(!mini)}
          >
            <Icon name="map" />
            小地图
          </button>
          <button
            disabled={!layout}
            aria-pressed={sideVisible}
            onClick={() => {
              setFocus(false)
              setShowVideo(!sideVisible)
            }}
          >
            <Icon name="camera" />
            {src ? '视频' : '数据'}
          </button>
          <button
            aria-pressed={graphVisible}
            disabled={!item}
            onClick={() => {
              setFocus(false)
              setChart(!graphVisible)
            }}
          >
            <Icon name="chart" />
            图表
          </button>
        </div>
        <div>
          <button
            onClick={() => {
              video.current?.pause()
              setPlaying(false)
              open(true)
            }}
          >
            赛道库
          </button>
          <button
            disabled={!layout || !item?.lap.lapNum}
            onClick={() => {
              video.current?.pause()
              setSettingsOpen(false)
              setDual(true)
            }}
          >
            双车对比
          </button>
          <button
            disabled={!layout}
            className="ml-config"
            aria-label="设置"
            aria-expanded={settingsOpen}
            aria-controls="ml-appearance"
            onClick={() => setSettingsOpen(!settingsOpen)}
          >
            <Icon name="settings" />
            设置
          </button>
        </div>
      </header>
      {library && chooser}
      <main
        data-empty={!item}
        className={
          !layout ? 'ml-wide ml-video-only' : sideVisible ? '' : 'ml-wide'
        }
        data-chart={!!item && graphVisible}
      >
        <section className="ml-track">
          <div
            ref={host}
            className="ml-host"
            onPointerDown={() => setSettingsOpen(false)}
          />
          <nav>
            <b>
              <Icon name="cube" />
              三维赛道
            </b>
            <div className="ml-segments">
              {modes.map((m) => (
                <button
                  key={m}
                  disabled={!layout || (!item && m === '跟车')}
                  aria-pressed={m === mode}
                  onClick={() => {
                    if (m === mode) {
                      engine.current?.view(m)
                      if (item && path)
                        engine.current?.frame(item.samples, t, look, path)
                    } else setMode(m)
                  }}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" stroke="currentColor" strokeLinejoin="round" fill="none" strokeWidth="1.8" aria-hidden="true">
                    <path d={m==='全景'?'M2 9L12 4L22 9L12 14ZM2 14L12 19L22 14':m==='俯视'?'M3 9V3H9M15 3H21V9M21 15V21H15M9 21H3V15M7 12H17M12 7V17':'M4 18L7 8H17L20 18ZM6 12H18M7 15H10M14 15H17M3 5H21'}/>
                  </svg>
                  {m}
                </button>
              ))}
            </div>
            <button
              className="ml-expand"
              aria-label={focus ? '恢复布局' : '专注赛道'}
              title={focus ? '恢复布局' : '专注赛道'}
              onClick={() => setFocus(!focus)}
            >
              <Icon name={focus ? 'restore' : 'expand'} />
            </button>
          </nav>
          {mini && layout && (
            <MiniMap track={layout.track} position={path?.(t)?.at(t)} />
          )}
          {layout && item && !path?.(t) && (
            <div className="ml-no-track">此处缺少连续定位数据</div>
          )}
          {settingsOpen && (
            <Appearance
              legacy={legacy}
              models={models}
              status={modelStatus}
              value={look}
              shift={shift && Math.hypot(shift.x, shift.y)}
              change={setLook}
              close={() => setSettingsOpen(false)}
            />
          )}
          {gpuError && <p>三维场景需要 WebGL 2，请开启浏览器硬件加速。</p>}
          <aside>
            <small>拖动旋转　右键平移　滚轮缩放</small>
            <button
              disabled={!item || !layout}
              aria-pressed={look.enabled}
              onClick={() => setLook({ ...look, enabled: !look.enabled })}
            >
              <Icon name="trail" />
              尾迹 · {look.enabled ? look.seconds + ' s' : '关'}
            </button>
          </aside>
        </section>
        <section className="ml-side" hidden={!sideVisible}>
          <nav>
            <b>
              <Icon name="camera" />
              {src ? '车载画面' : 'GPS 复盘'}
            </b>
            {item && src && (
              <>
                <small>第 {item.lap.lapNum} 圈</small>
                <button
                  aria-label={muted ? '取消静音' : '静音'}
                  onClick={() => setMuted(!muted)}
                >
                  <Icon name={muted ? 'mute' : 'sound'} />
                </button>
              </>
            )}
          </nav>
          {item && sample ? (
            <>
              {src ? (
                <video
                  src={src}
                  ref={video}
                  muted={muted}
                  playsInline
                  onPause={() => setPlaying(false)}
                  onPlay={() => setPlaying(true)}
                  onLoadedMetadata={() => seek(elapsed / duration)}
                  onError={() => setError('视频加载失败，请检查文件。')}
                />
              ) : (
                <div className="rh-gps">
                  <strong>
                    {item.lap.lapNum
                      ? '第 ' + item.lap.lapNum + ' 圈'
                      : '整段日志'}
                  </strong>
                  <h2>{clock(item.lap.lapTime)}</h2>
                  <small>
                    {item.lap.lapNum
                      ? (useTrackGate && layout
                          ? '赛道计时线 · '
                          : '仅 GPS · ') +
                        items.length +
                        ' 个完整圈'
                      : layout
                        ? '未检测到两次有效过线，仅按时间复盘'
                        : '片段可在赛道库手动匹配，仍需有效定位'}
                  </small>
                </div>
              )}
              <div className="ml-telemetry">
                <b>
                  <Icon name="target" />
                  实时数据
                </b>
                <div className="ml-measures">
                  <GPlot sample={sample} samples={item.samples} />
                  <div className="ml-values">
                    <div>
                      速度
                      <strong>
                        {sample.speed.toFixed(1)}
                        <small>km/h</small>
                      </strong>
                    </div>
                    <div>
                      本圈里程
                      <strong>
                        {Math.max(
                          0,
                          sample.distance - item.samples[0].distance,
                        ).toFixed(1)}
                        <small>m</small>
                      </strong>
                    </div>
                    <div>
                      横向 G
                      <strong>
                        {sample.gLat.toFixed(2)}
                        <small>g</small>
                      </strong>
                    </div>
                    <div>
                      纵向 G
                      <strong>
                        {sample.gLong.toFixed(2)}
                        <small>g</small>
                      </strong>
                    </div>
                  </div>
                </div>
              </div>
            </>
          ) : onLog && !local ? (
            <div className="rh-gps">
              <strong>{layout?.track.name}</strong>
              {layout && isChiyuan(layout.track) ? (
                <>
                  <div className="ml-options" role="group" aria-label="赤鸢布局">
                    {allowed.map(l => (
                      <button key={l.track.id} aria-pressed={layout === l}
                        onClick={() => prefer(l)}>{l.track.id.slice(-2)}</button>
                    ))}
                  </div>
                  <span>{layout.track.layout} · {layout.length.toFixed(0)} m</span>
                </>
              ) : <small>选择这个场地的日志开始复盘</small>}
              <label className="track-upload">
                {reading ? '读取中…' : '导入 GPS 日志'}
                <input
                  type="file"
                  accept=".dlap,.vbo"
                  disabled={reading}
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    if (file) void importLog(file)
                    e.target.value = ''
                  }}
                />
              </label>
              {logError && <small role="alert">{logError}</small>}
            </div>
          ) : (
            <p>
              {local
                ? '正在读取麦浪日志…'
                : '返回工作台，导入 DLAP、VBO 或带 GPS 的视频，需要两次过线才能回放完整圈。'}
            </p>
          )}
          {error && <p role="alert">{error}</p>}
        </section>
        {item && (
          <section className="ml-log">
            <nav>
              <div className="ml-transport">
                <button
                  aria-label="上一圈"
                  disabled={lapIndex <= 0}
                  onClick={() => choose(items[lapIndex - 1].lap.lapNum)}
                >
                  <Icon name="prev" />
                </button>
                <button
                  className="ml-play"
                  aria-keyshortcuts="Space"
                  title={playing ? '暂停（空格）' : '播放（空格）'}
                  aria-label={playing ? '暂停' : '播放'}
                  onClick={toggle}
                >
                  <Icon name={playing ? 'pause' : 'play'} />
                </button>
                <button
                  aria-label="下一圈"
                  disabled={lapIndex >= items.length - 1}
                  onClick={() => choose(items[lapIndex + 1].lap.lapNum)}
                >
                  <Icon name="next" />
                </button>
              </div>
              <div
                className="ml-segments ml-rates"
                role="group"
                aria-label="播放速度"
              >
                {[0.25, 0.5, 1, 1.25, 1.5, 2].map((n) => (
                  <button
                    key={n}
                    aria-pressed={rate === n}
                    onClick={() => changeRate(n)}
                  >
                    {n}×
                  </button>
                ))}
              </div>
              <input
                aria-label="本圈进度"
                style={{
                  background:
                    'linear-gradient(to right,#0a84ff ' +
                    (elapsed / duration) * 100 +
                    '%,#49494d 0)',
                }}
                type="range"
                min={0}
                max={1}
                step={0.0001}
                value={elapsed / duration}
                onChange={(e) => seek(+e.target.value)}
              />
              <div className="ml-clock">
                <b>{clock(elapsed)}</b>
                <small> / {clock(duration)}</small>
              </div>
              <select
                aria-label="选择圈次"
                value={item.lap.lapNum}
                onChange={(e) => choose(+e.target.value)}
              >
                {items.map(({ lap: l }) => (
                  <option key={l.lapNum} value={l.lapNum}>
                    {l.lapNum ? '第 ' + l.lapNum + ' 圈' : '日志片段'}　
                    {clock(l.lapTime)} {l.isBest ? '★' : ''}
                  </option>
                ))}
              </select>
            </nav>
            {graphVisible && (
              <Graph item={item} progress={elapsed / duration} seek={seek} />
            )}
          </section>
        )}
      </main>
    </section>
  )
}

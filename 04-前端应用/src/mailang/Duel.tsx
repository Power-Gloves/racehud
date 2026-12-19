import { Movie } from './Movie'
import type { Key } from './film'
import { Race } from './Race'
import { Analysis } from './Analysis'
import { sectors, review, type Sector } from '../tracks/sectors'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { catalog } from '../tracks/catalog'
import { compareAt } from '../tracks/comparison'
import type { ComparableLap } from '../telemetry/lapCompare'
import { interpolateSampleAt } from '../telemetry/laps'
import { Drivers, type Group } from './Drivers'
import {
  best,
  driverLaps,
  validRuns,
  makeRun,
  zero,
  type Driver,
  type Run,
} from '../tracks/sessions'
import type { Sample } from '../types'
import { GPlot } from './Instruments'
import './review.css'
import type { Look } from './Appearance'
import { createTrack } from './scene'
import { Icon, MiniMap } from './Instruments'
import { kits, type Model } from './showroom'
import './duel.css'

const colors = ['#48a5ff', '#ff913b']
const views = ['智能', '跟随 A', '跟随 B', '俯视', '全景']
const clock = (t: number) =>
  Math.floor(Math.round(t * 1000) / 60000) +
  ':' +
  ((Math.round(t * 1000) % 60000) / 1000).toFixed(3).padStart(6, '0')
const signed = (n: number, d = 3) => (n > 0 ? '+' : '') + n.toFixed(d)
type Props = {
  items: ComparableLap[]
  first: ComparableLap
  layout: (typeof catalog)[number]
  src?: string
  raw?: Sample[]
  videoDuration?: number
  relativeTime?: boolean
  look: Look
  models: Model[]
  back: () => void
}
function read(run: Run, t: number) {
  return interpolateSampleAt(run.item.samples, run.item.lap.startT + 1000 * t)!
}

export function Duel(props: Props) {
  const { first, layout, items, look, back } = props
  const [groups, setGroups] = useState<Group[]>(() => {
    const samples =
      props.raw ??
      items
        .flatMap((i) => i.samples.slice(0, -1))
        .concat(items[items.length - 1].samples.slice(-1))
    const driver: Driver = {
      ...zero,
      relativeTime: props.relativeTime,
      name: '车手 1',
      id: 'base',
      samples,
      src: props.src,
      duration:
        props.videoDuration ??
        Math.max(...items.map((i) => i.videoEndSec)) + 0.001,
      videoShift: props.src
        ? first.videoStartSec - (first.lap.startT - samples[0].t) / 1000
        : 0,
    }
    const ref = makeRun(first, layout, look.smoothing, driver)
    return [
      {
        driver,
        runs: ref
          ? validRuns(items, layout, look.smoothing, driver, ref.axis)
          : [],
      },
    ]
  })
  const urls = useRef(new Set<string>())
  useEffect(
    () => () => {
      urls.current.forEach((url) => URL.revokeObjectURL(url))
    },
    [],
  )
  const base = groups[0].runs
  const ref = useRef((base.find((r) => r.item === first) ?? base[0])?.axis)
  const [racing, watch] = useState(false)
  const [manage, open] = useState(false)
  const [choice, pick] = useState<Run[]>()
  const [version, reset] = useState(0)
  const runs = useMemo(() => groups.flatMap((g) => g.runs), [groups])
  function apply(next: Group[], selected?: Run[]) {
    setGroups(next)
    pick(selected)
    open(false)
    reset((n) => n + 1)
  }
  function save(d: Driver) {
    const next = validRuns(
      driverLaps(d, layout, ref.current.origin),
      layout,
      look.smoothing,
      d,
      ref.current,
    )
    if (!next.length)
      throw Error(
        '未找到可比较的完整圈，请检查赛道、视频偏移、定位断采与过线次数',
      )

    const g = { driver: d, runs: next }
    const editing = groups.some((x) => x.driver.id === d.id)
    const updated = editing
      ? groups.map((x) => (x.driver.id === d.id ? g : x))
      : [...groups, g]
    if (!editing && d.src) urls.current.add(d.src)
    const other = updated.find((x) => x !== g)
    apply(
      updated,
      other
        ? d.id === 'base'
          ? [best(next), best(other.runs)]
          : [best(other.runs), best(next)]
        : undefined,
    )
  }
  function remove(id: string) {
    const url = groups.find((g) => g.driver.id === id)?.driver.src
    if (url && urls.current.delete(url)) URL.revokeObjectURL(url)
    apply(groups.filter((g) => g.driver.id !== id))
  }
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (manage) {
        e.stopPropagation()
        open(false)
      } else if (racing) {
        e.stopPropagation()
        watch(false)
      }
    }
    window.addEventListener('keydown', esc, true)
    return () => window.removeEventListener('keydown', esc, true)
  }, [manage, racing])
  return (
    <div
      onDrop={(e) => {
        e.preventDefault()
        e.stopPropagation()
      }}
      onDragEnter={(e) => e.stopPropagation()}
      onDragOver={(e) => e.preventDefault()}
    >
      {runs.length < 2 ? (
        <section className="ml-studio duel">
          <header className="ml-bar">
            <button onClick={back}>返回单车</button>
          </header>
          <p>
            {runs.length
              ? '只有一个有效圈，可以再加入一位车手。'
              : '所选圈定位不连续或无法匹配，请返回选择其他圈次。'}
          </p>
          {runs.length > 0 && (
            <button onClick={() => open(true)}>车手管理</button>
          )}
        </section>
      ) : racing ? (
        <Race
          layout={layout}
          groups={groups}
          look={look}
          close={() => watch(false)}
          manage={() => open(true)}
        />
      ) : (
        <Player
          race={(pair) => {
            pick(pair)
            watch(true)
          }}
          key={version}
          {...props}
          runs={runs}
          groups={groups}
          choice={choice}
          manage={() => open(true)}
        />
      )}
      {manage && (
        <div className="ml-studio rh-modal">
          <Drivers
            groups={groups}
            save={save}
            remove={remove}
            close={() => open(false)}
          />
        </div>
      )}
    </div>
  )
}

function Player({
  runs,
  race,
  groups,
  choice,
  manage,
  first,
  layout,
  look,
  models,
  back,
}: Props & {
  race: (pair: Run[]) => void
  runs: Run[]
  groups: Group[]
  choice?: Run[]
  manage: () => void
}) {
  const host = useRef<HTMLDivElement>(null),
    scene = useRef<ReturnType<typeof createTrack>>()
  const videos = useRef<(HTMLVideoElement | null)[]>([])
  const [a, setA] = useState(
    () =>
      choice?.[0] ?? runs.find((r) => r.item === first) ?? best(groups[0].runs),
  )
  const [b, setB] = useState(
    () =>
      choice?.[1] ??
      (groups.length > 1
        ? best(groups[1].runs)
        : (runs.find((r) => r.item.lap.lapNum === 12 && r !== a) ??
          runs.find((r) => r !== a)!)),
  )
  const pair = useMemo(() => [a, b], [a, b])
  const [movie, exporting] = useState(false),
    [keys, record] = useState<Key[]>([])
  useEffect(() => {
    if (!movie) return
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        if (!document.querySelector('.rh-card progress')) exporting(false)
      }
    }
    window.addEventListener('keydown', esc, true)
    return () => window.removeEventListener('keydown', esc, true)
  }, [movie])
  function keyframe() {
    if (!scene.current) return
    play(false)
    record(
      [
        ...keys.filter((k) => Math.abs(k.time - time) > 0.001),
        { time, pose: scene.current.cameraPose() },
      ].sort((a, b) => a.time - b.time),
    )
  }
  const [analysis, inspect] = useState(false),
    [loop, repeat] = useState(false),
    [selected, select] = useState<Sector>(),
    [sort, order] = useState(0)
  const parts = useMemo(
    () => sectors(layout, groups[0].runs[0].axis.origin),
    [layout, groups],
  )
  const data = useMemo(() => review(parts, pair, runs), [parts, pair, runs])
  const [time, setTime] = useState(0),
    [playing, play] = useState(false),
    [rate, setRate] = useState(1)
  const [distance, setDistance] = useState(false),
    [view, setView] = useState(0),
    [settings, configure] = useState(false)
  const [ghost, setGhost] = useState(true),
    [labels, setLabels] = useState(true),
    [seconds, setSeconds] = useState(5)
  const [audio, setAudio] = useState(-1),
    [error, setError] = useState(''),
    [message, setMessage] = useState('')
  const [options, setOptions] = useState(() =>
    colors.map(
      (color, i): Look => ({
        ...look,
        align: false,
        color,
        kit: i ? 6 : 3,
        model: models.some((m) => m.key === look.model)
          ? look.model
          : models.find((m) => m.key === 'mod')?.key,
        kart: '竞技车',
        suit: i ? '#8e3515' : '#164c9a',
        helmet: i ? '#ff7621' : '#218cff',
        driver: true,
        closeUp: false,
        dof: false,
        enabled: true,
        style: '单线',
        effect: '细线',
        pixels: 2.75,
        opacity: 95,
      }),
    ),
  )
  const limit = distance
    ? a.axis.duration
    : Math.max(a.axis.duration, b.axis.duration)
  const windowStart = selected
    ? Math.max(0, a.axis.timeAt(selected.start) - 3)
    : 0
  const windowEnd = selected
    ? Math.min(limit, a.axis.timeAt(selected.end) + 3)
    : limit
  const chooseSector = useCallback(
    (s?: Sector) => {
      select(s)
      repeat(!!s)
      play(false)
      if (s) {
        if (!distance) record([])
        setDistance(true)
        setTime(Math.max(0, a.axis.timeAt(s.start) - 3))
      }
    },
    [distance, a],
  )
  const closeReview = useCallback(() => inspect(false), [])
  const current = compareAt(a.axis, b.axis, time, distance)
  const fraction = distance ? current.s / layout.length : time / limit
  const jump = (f: number) => {
    const t = distance ? a.axis.timeAt(f * layout.length) : f * limit
    if (t < windowStart || t >= windowEnd) repeat(false)
    setTime(t)
  }
  const samples = pair.map((r, i) => read(r, current.times[i]))
  const times = pair.map((r, i) =>
    Math.min(r.item.lap.endT, r.item.lap.startT + 1000 * current.times[i]),
  )
  const positions = pair.map((r, i) => r.path(times[i])?.at(times[i]))
  const [retry, reset] = useState(0)
  const [revision, bump] = useState(0)
  useEffect(() => {
    if (!host.current) return
    try {
      scene.current = createTrack(host.current, setMessage, layout.track, true)
    } catch {
      setError('三维场景加载失败，请检查 WebGL 2')
      return
    }
    const canvas = host.current.querySelector('canvas')
    const lost = (e: Event) => {
      e.preventDefault()
      play(false)
      setError('三维画面已中断')
    }
    canvas?.addEventListener('webglcontextlost', lost)
    return () => {
      canvas?.removeEventListener('webglcontextlost', lost)
      scene.current?.dispose()
      scene.current = undefined
    }
  }, [layout, retry])
  useEffect(() => {
    options.forEach(
      (o, i) =>
        void scene.current?.selectCar(
          i,
          models.find((m) => m.key === o.model),
          o.kit ?? 0,
        ),
    )
  }, [
    models,
    options[0].model,
    options[1].model,
    options[0].kit,
    options[1].kit,
    layout,
    retry,
  ])
  useEffect(() => {
    scene.current?.view(view === 3 ? '俯视' : view === 4 ? '全景' : '跟车')
  }, [view, layout, retry])
  useEffect(() => {
    scene.current?.multi(
      pair.map((r, i) => ({
        samples: r.item.samples,
        time: times[i],
        path: r.path,
        name: i ? 'B' : 'A',
        look: { ...options[i], seconds, enabled: seconds > 0, marker: labels },
      })),
      view - 1,
      ghost,
    )
  }, [pair, time, distance, view, options, seconds, labels, ghost, retry])
  useEffect(() => {
    if (!playing) return
    let id = 0,
      last = performance.now()
    function tick(now: number) {
      const dt = Math.max(0, Math.min(0.25, (now - last) / 1000))
      last = now
      if (videos.current.every((v) => !v || (v.readyState >= 2 && !v.seeking)))
        setTime((t) =>
          loop && (t + dt * rate >= windowEnd || t < windowStart)
            ? windowStart
            : Math.min(limit, t + dt * rate),
        )
      id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [playing, rate, limit, loop, windowStart, windowEnd])
  useEffect(() => {
    if (time >= limit && playing) play(false)
  }, [time, limit, playing])
  // 两个解码器共用回放时钟。距离模式按局部时间映射调速，小误差柔性追赶，大误差重新定位。
  useEffect(() => {
    videos.current.forEach((v, i) => {
      if (!v || !v.readyState) return
      const r = pair[i],
        t = current.times[i],
        want = r.item.videoStartSec + t,
        drift = want - v.currentTime
      const advancing = playing && t < r.axis.duration
      if (!advancing) v.pause()
      if (
        Math.abs(drift) > (advancing ? 0.18 : 0.006) &&
        (!v.seeking || !advancing)
      )
        v.currentTime = want
      if (!advancing) return
      let ratio = 1
      if (distance && i) {
        const l = Math.max(0, time - 0.22),
          h = Math.min(limit, time + 0.22)
        if (h > l)
          ratio =
            (b.axis.timeAt(a.axis.distanceAt(h)) -
              b.axis.timeAt(a.axis.distanceAt(l))) /
            (h - l)
      }
      const speed = Math.min(
        4,
        Math.max(
          0.125,
          rate * ratio + Math.max(-0.25, Math.min(0.25, drift * 1.5)),
        ),
      )
      if (Math.abs(v.playbackRate - speed) > 0.025) v.playbackRate = speed
      if (v.paused)
        void v.play().catch((e) => {
          if (e.name !== 'AbortError') {
            play(false)
            setError('视频播放失败，请确认浏览器支持该视频编码')
          }
        })
    })
  }, [pair, time, playing, rate, distance, revision])
  const restart = (x: Run, y: Run) => {
    play(false)
    setTime(0)
    select(undefined)
    repeat(false)
    record([])
    setA(x)
    setB(y)
  }
  const toggle = () => {
    if (error) return
    if (time >= limit) setTime(loop ? windowStart : 0)
    play(!playing)
  }
  function update(i: number, change: Partial<Look>) {
    setOptions((old) => old.map((o, j) => (i === j ? { ...o, ...change } : o)))
  }
  return (
    <section
      className="ml-studio duel"
      role="dialog"
      aria-label="双车对比"
      onDragEnter={(e) => e.stopPropagation()}
      onDrop={(e) => {
        e.preventDefault()
        e.stopPropagation()
      }}
      onDragOver={(e) => e.preventDefault()}
    >
      <header className="ml-bar">
        <div>
          <button onClick={back} aria-label="返回单车">
            <Icon name="back" />
          </button>
          <h1>{layout.track.name}</h1>
          <small>双车对比</small>
        </div>
        <div className="ml-segments ml-rates">
          {['时间同步', '距离同步'].map((s, i) => (
            <button
              key={s}
              aria-pressed={distance === !!i}
              onClick={() => {
                setTime(Math.min(time, a.axis.duration))
                if (distance !== !!i) record([])
                setDistance(!!i)
              }}
            >
              {s}
            </button>
          ))}
        </div>
        <div>
          <button
            onClick={() => {
              play(false)
              exporting(true)
            }}
          >
            三维导出
          </button>
          <button onClick={() => race(pair)}>比赛回放</button>
          <button
            aria-pressed={analysis}
            onClick={() => {
              inspect(!analysis)
            }}
          >
            分段分析
          </button>
          <button
            onClick={() => {
              play(false)
              manage()
            }}
          >
            车手管理
          </button>
          <button onClick={() => restart(b, a)}>⇄ 交换 A/B</button>
          <button
            className="ml-config"
            aria-expanded={settings}
            onClick={() => configure(!settings)}
          >
            <Icon name="settings" />
            设置
          </button>
        </div>
      </header>
      {movie && (
        <Movie
          limit={limit}
          start={windowStart}
          end={windowEnd}
          keys={keys}
          close={() => exporting(false)}
          render={async (shot, signal, update) => {
            const { film } = await import('./film')
            const { downloadBlob } = await import('../export/exporter')
            const engine = scene.current
            if (signal.aborted) throw Error('已取消导出')
            if (!engine) throw Error('三维画面未就绪')
            try {
              const blob = await film(
                engine,
                pair,
                options.map((o) => ({
                  ...o,
                  seconds,
                  enabled: seconds > 0,
                  marker: false,
                })),
                distance,
                ghost,
                shot,
                signal,
                update,
              )
              downloadBlob(
                blob,
                'RaceHUD-L' +
                  a.item.lap.lapNum +
                  '-L' +
                  b.item.lap.lapNum +
                  '.mp4',
              )
            } finally {
              if (scene.current === engine)
                engine.multi(
                  pair.map((r, i) => ({
                    samples: r.item.samples,
                    time: times[i],
                    path: r.path,
                    name: i ? 'B' : 'A',
                    look: {
                      ...options[i],
                      seconds,
                      enabled: seconds > 0,
                      marker: labels,
                    },
                  })),
                  view - 1,
                  ghost,
                )
            }
          }}
        />
      )}
      <main data-chart="true">
        <section className="ml-track">
          <div
            className="ml-host"
            ref={host}
            onPointerDown={() => configure(false)}
          />
          <nav>
            <b>
              <Icon name="cube" />
              三维赛道
            </b>
            <div className="ml-segments">
              {views.map((s, i) => (
                <button
                  key={i}
                  aria-pressed={view === i}
                  onClick={() => setView(i)}
                >
                  {s}
                </button>
              ))}
            </div>
          </nav>
          <MiniMap
            track={layout.track}
            position={positions[0]}
            second={positions[1]}
          />
          <aside>
            <div className="rh-actions">
              <button onClick={keyframe}>
                ＋ 关键帧{keys.length ? ' · ' + keys.length : ''}
              </button>
              {!!keys.length && (
                <button onClick={() => record([])}>清空镜头</button>
              )}
            </div>
          </aside>
          <div className="duel-gap">
            <div>
              <small>同位置 Δ · B − A</small>
              <strong
                style={{ color: current.delta > 0 ? colors[1] : colors[0] }}
              >
                {signed(current.delta)} s
              </strong>
            </div>
            <div>
              <small>
                {distance
                  ? '当前位置'
                  : Math.abs(current.gap) < 0.05
                    ? '沿程差'
                    : current.gap > 0
                      ? 'A 领先'
                      : 'B 领先'}
              </small>
              <strong>
                {(distance ? current.s : Math.abs(current.gap)).toFixed(1)} m
              </strong>
            </div>
          </div>
          {(error || message) && (
            <div className="duel-error">
              {error || message}{' '}
              {error && (
                <button
                  onClick={() => {
                    setError('')
                    reset((n) => n + 1)
                    videos.current.forEach((v) => v?.load())
                  }}
                >
                  重新加载
                </button>
              )}
            </div>
          )}
          {settings && (
            <div className="ml-appearance duel-options">
              <div className="ml-title">
                <b>对比设置</b>
                <button onClick={() => configure(false)} aria-label="关闭设置">
                  ×
                </button>
              </div>
              {options.map((o, i) => (
                <div key={i}>
                  <div className="ml-title">
                    <b style={{ color: o.color }}>{i ? 'B' : 'A'} 车</b>
                    <label>
                      头盔
                      <input
                        type="color"
                        value={o.helmet}
                        onChange={(e) => update(i, { helmet: e.target.value })}
                      />
                    </label>
                  </div>
                  <select
                    aria-label={(i ? 'B' : 'A') + ' 车型'}
                    value={o.model || o.kart}
                    onChange={(e) => {
                      const v = e.target.value
                      update(
                        i,
                        v === '娱乐车' || v === '竞技车'
                          ? { model: '', kart: v }
                          : { model: v },
                      )
                    }}
                  >
                    <option>竞技车</option>
                    <option>娱乐车</option>
                    {models.map((m) => (
                      <option key={m.key} value={m.key}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                  {o.model === 'mod' && (
                    <select
                      aria-label={(i ? 'B' : 'A') + ' 涂装'}
                      value={o.kit}
                      onChange={(e) => update(i, { kit: +e.target.value })}
                    >
                      {kits.map((k, n) => (
                        <option key={k} value={n}>
                          {k}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              ))}
              <div className="ml-title">
                <b>尾迹时长</b>
              </div>
              <div className="ml-options">
                {[0, 3, 5, 10].map((n) => (
                  <button
                    key={n}
                    aria-pressed={seconds === n}
                    onClick={() => setSeconds(n)}
                  >
                    {n ? n + ' 秒' : '关'}
                  </button>
                ))}
              </div>
              <div className="ml-title">
                <b>重叠时淡化 B 车</b>
                <button
                  role="switch"
                  aria-label="幽灵车"
                  aria-checked={ghost}
                  onClick={() => setGhost(!ghost)}
                />
              </div>
              <div className="ml-title">
                <b>车速标签</b>
                <button
                  role="switch"
                  aria-label="车速标签"
                  aria-checked={labels}
                  onClick={() => setLabels(!labels)}
                />
              </div>
              <small>使用独立定位。距离同步会调整 B 车视频播放速度。</small>
            </div>
          )}
        </section>
        {analysis && (
          <Analysis
            data={data}
            pair={pair}
            layout={layout}
            selected={selected}
            select={chooseSector}
            loop={loop}
            repeat={repeat}
            sort={sort}
            order={order}
            close={closeReview}
          />
        )}
        <section
          className="duel-videos"
          style={analysis ? { display: 'none' } : undefined}
        >
          {pair.map((r, i) => (
            <div className="duel-feed" key={i}>
              <nav>
                <b style={{ background: colors[i] }}>{i ? 'B' : 'A'}</b>
                {groups.length > 1 && (
                  <select
                    className="rh-name"
                    aria-label={(i ? 'B' : 'A') + ' 车手'}
                    value={r.driver.id}
                    onChange={(e) => {
                      const x = best(
                        groups
                          .find((g) => g.driver.id === e.target.value)!
                          .runs.filter((k) => k !== pair[1 - i]),
                      )
                      if (i) restart(a, x)
                      else restart(x, b)
                    }}
                  >
                    {groups.map((g) => (
                      <option
                        key={g.driver.id}
                        value={g.driver.id}
                        disabled={!g.runs.some((k) => k !== pair[1 - i])}
                      >
                        {g.driver.name}
                      </option>
                    ))}
                  </select>
                )}
                <select
                  aria-label={(i ? 'B' : 'A') + ' 圈次'}
                  value={r.item.lap.lapNum}
                  onChange={(e) => {
                    const x = runs.find(
                      (k) =>
                        k.driver === r.driver &&
                        k.item.lap.lapNum === +e.target.value,
                    )!
                    if (i) restart(a, x)
                    else restart(x, b)
                  }}
                >
                  {runs
                    .filter((x) => x.driver === r.driver)
                    .map((x) => (
                      <option
                        key={x.item.lap.lapNum}
                        disabled={x === pair[1 - i]}
                        value={x.item.lap.lapNum}
                      >
                        第 {x.item.lap.lapNum} 圈　{clock(x.axis.duration)}{' '}
                        {x.item.lap.isBest ? '★' : ''}
                      </option>
                    ))}
                </select>
                <button
                  aria-label={(i ? 'B' : 'A') + ' 声音'}
                  disabled={!r.driver.src}
                  aria-pressed={audio === i}
                  onClick={() => setAudio(audio === i ? -1 : i)}
                >
                  <Icon name={audio === i ? 'sound' : 'mute'} />
                </button>
              </nav>
              {r.driver.src ? (
                <video
                  key={r.driver.id}
                  src={r.driver.src}
                  ref={(v) => {
                    videos.current[i] = v
                  }}
                  playsInline
                  muted={audio !== i}
                  onLoadedMetadata={() => bump((n) => n + 1)}
                  onError={() => {
                    play(false)
                    setError('视频加载失败')
                  }}
                />
              ) : (
                <div className="rh-gps">
                  <GPlot samples={r.item.samples} sample={samples[i]} />
                  <small>仅 GPS · 加速度分布</small>
                </div>
              )}
              <footer>
                <strong style={{ color: colors[i] }}>
                  {samples[i].speed.toFixed(1)} <small>km/h</small>
                </strong>
                <span>横向 {signed(samples[i].gLat, 2)} g</span>
                <span>
                  {current.times[i] >= r.axis.duration ? '完赛 ' : ''}
                  {clock(current.times[i])}
                </span>
              </footer>
            </div>
          ))}
        </section>
        <section className="ml-log">
          <nav>
            <div className="ml-transport">
              <button
                aria-label="回到起点"
                onClick={() => setTime(loop ? windowStart : 0)}
              >
                <Icon name="prev" />
              </button>
              <button
                className="ml-play"
                aria-label={playing ? '暂停' : '播放'}
                onClick={toggle}
              >
                <Icon name={playing ? 'pause' : 'play'} />
              </button>
            </div>
            {selected && (
              <button title="退出分段复盘" onClick={() => chooseSector()}>
                {selected.name} {loop ? '循环' : ''} ×
              </button>
            )}
            {analysis && (
              <div className="rh-actions">
                {[-1, 1].map((n) => (
                  <button
                    key={n}
                    onClick={() => {
                      play(false)
                      setTime(Math.max(0, Math.min(limit, time + n / 30)))
                    }}
                  >
                    {n < 0 ? '−' : '+'} 1/30 s
                  </button>
                ))}
              </div>
            )}
            <div className="ml-segments ml-rates">
              {[0.25, 0.5, 1, 1.5, 2].map((n) => (
                <button
                  key={n}
                  aria-pressed={rate === n}
                  onClick={() => setRate(n)}
                >
                  {n}×
                </button>
              ))}
            </div>
            <input
              type="range"
              aria-label="对比进度"
              value={fraction}
              min={0}
              max={1}
              step={0.0001}
              onChange={(e) => jump(+e.target.value)}
              style={{
                background:
                  'linear-gradient(to right,#0a84ff ' +
                  100 * fraction +
                  '%,#49494d 0)',
              }}
            />
            <div className="ml-clock">
              {distance
                ? current.s.toFixed(1) + ' / ' + layout.length.toFixed(1) + ' m'
                : clock(time) + ' / ' + clock(limit)}
            </div>
          </nav>
          <Plot
            pair={pair}
            distance={distance}
            fraction={fraction}
            jump={jump}
            limit={limit}
            delta={current.delta}
          />
        </section>
      </main>
    </section>
  )
}

function Plot({
  pair,
  distance,
  fraction,
  jump,
  limit,
  delta,
}: {
  pair: Run[]
  distance: boolean
  fraction: number
  jump: (f: number) => void
  limit: number
  delta: number
}) {
  const max = distance ? pair[0].axis.length : limit
  const graph = useMemo(() => {
    const points = Array.from({ length: 601 }, (_, i) => {
      const x = (max * i) / 600,
        t = distance ? pair[0].axis.timeAt(x) : x
      const { times, delta } = compareAt(
        pair[0].axis,
        pair[1].axis,
        t,
        distance,
      )
      return [...pair.map((r, j) => read(r, times[j]).speed), delta]
    })
    const speeds = points.flatMap((p) => p.slice(0, 2)),
      low = Math.min(...speeds),
      high = Math.max(...speeds)
    const bound = Math.max(0.1, ...points.map((p) => Math.abs(p[2])))
    return [0, 1, 2].map((j) =>
      points
        .map(
          (p, i) =>
            (i ? 'L' : 'M') +
            i +
            ' ' +
            (j === 2
              ? 91 - (p[j] * 25) / bound
              : 54 - ((p[j] - low) * 49) / Math.max(high - low, 1)
            ).toFixed(2),
        )
        .join(''),
    )
  }, [pair, distance, max])
  function drag(e: React.PointerEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect()
    jump(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)))
  }
  return (
    <div className="duel-plot">
      <div>
        <b>
          速度 <small>km/h</small>
        </b>
        <b>
          Δ B − A <small>{signed(delta)} s</small>
        </b>
      </div>
      <div
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          drag(e)
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) drag(e)
        }}
      >
        <svg viewBox="0 0 600 120" preserveAspectRatio="none">
          {Array.from({ length: 11 }, (_, i) => (
            <path key={i} d={'M' + i * 60 + ' 0v120'} stroke="#ffffff10" />
          ))}
          <path
            d="M0 60H600 M0 91H600"
            stroke="#ffffff32"
            strokeDasharray="3 4"
          />
          <path d={graph[2] + 'L600 91H0Z'} fill="#bb97ff20" />
          {graph.map((d, i) => (
            <path
              key={i}
              d={d}
              fill="none"
              stroke={colors[i] ?? '#c9a5ff'}
              strokeWidth="1.7"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
        <i style={{ left: fraction * 100 + '%' }} />
        <footer>
          {Array.from({ length: 11 }, (_, i) => (
            <span key={i}>
              {((max * i) / 10).toFixed(distance ? 0 : 1)}
              {distance ? 'm' : 's'}
            </span>
          ))}
        </footer>
      </div>
    </div>
  )
}

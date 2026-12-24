import { selectMedia, videoObjectUrl, videoTypes } from '../telemetry/media'
import { pickerAccept } from '../components/pickerAccept'
import { useEffect, useRef, useState } from 'react'
import {
  parseTelemetryFile,
  readVideoGps,
  autoSync,
} from '../telemetry'
import { zero, type Driver, type Run } from '../tracks/sessions'
import type { Sample } from '../types'

async function duration(url: string) {
  const el = document.createElement('video')
  try {
    return await new Promise<number>((resolve, reject) => {
      el.preload = 'metadata'
      el.onloadedmetadata = () =>
        Number.isFinite(el.duration)
          ? resolve(el.duration)
          : reject(Error('无法读取视频时长'))
      el.onerror = () => reject(Error('无法解码视频，请检查编码'))
      el.src = url
    })
  } finally {
    el.removeAttribute('src')
    el.load()
  }
}
export type Group = { driver: Driver; runs: Run[] }
export function Drivers({
  groups,
  save,
  remove,
  close,
}: {
  groups: Group[]
  save: (d: Driver) => void
  remove: (id: string) => void
  close: () => void
}) {
  const [index, edit] = useState(groups.length)
  const current = groups[index]?.driver
  const [log, setLog] = useState<File>(),
    [video, setVideo] = useState<File>()
  const [name, rename] = useState(''),
    [params, change] = useState(zero)
  const [busy, wait] = useState(false),
    [msg, status] = useState('')
  const abort = useRef<AbortController>()
  useEffect(() => () => abort.current?.abort(), [])
  function select(i: number) {
    edit(i)
    setLog(undefined)
    setVideo(undefined)
    status('')
    const d = groups[i]?.driver
    rename(d?.name ?? '')
    change(
      d
        ? {
            videoShift: d.videoShift,
            clock: d.clock,
            x: d.x,
            y: d.y,
            drift: d.drift,
          }
        : zero,
    )
  }
  function pick(input: HTMLInputElement, kind: 'video' | 'log') {
    const file = input.files?.[0]
    if (!file) return
    const selection = selectMedia([file])
    if ('error' in selection || !selection[kind]) {
      input.value = ''
      if (kind === 'log') setLog(undefined)
      else setVideo(undefined)
      status(kind === 'log' ? '请选择 DLAP 或 VBO 日志' : '请选择视频文件')
      return
    }
    pair(kind === 'video' ? file : video, kind === 'log' ? file : log)
  }
  function pair(nextVideo?: File, nextLog?: File) {
    setLog(nextLog)
    setVideo(nextVideo)
    change({ ...params, videoShift: 0 })
    status('')
    if (nextVideo && nextLog) void read(true, nextVideo, nextLog)
  }
  async function read(sync: boolean, clip = video, gps = log) {
    const ctl = (abort.current = new AbortController())
    let url = ''
    wait(true)
    status(sync ? '正在匹配视频与日志…' : '正在检查赛道、圈次和视频覆盖…')
    try {
      if (sync && clip && gps) {
        const raw = await parseTelemetryFile(gps)
        const a = await autoSync(clip, raw.samples, undefined, ctl.signal)
        if (ctl.signal.aborted) return
        if (a && 'saved' in a) {
          change({...params,videoShift:a.lagSeconds})
          status('已恢复 RaceHUD 时间偏移')
          return
        }
        if (!a || a.score < 0.3 || a.confidence < 0.1)
          throw Error('对齐置信度不足，请手动填写偏移')
        change({ ...params, videoShift: +a.lagSeconds.toFixed(3) })
        status(
          '已估算偏移，置信度 ' +
            Math.round(a.confidence * 100) +
            '% ，请核对画面',
        )
        return
      }
      const id = current?.id ?? crypto.randomUUID()
      const label =
        name.trim() || current?.name || '车手 ' + (groups.length + 1)
      let d: Driver
      if (current) d = { ...current, ...params, name: label }
      else {
        let samples: Sample[]
        let relativeTime = false
        let lead = 0
        if (log) {
          const raw = await parseTelemetryFile(log)
          samples = raw.samples
          relativeTime = !!raw.meta.relativeTime
        } else if (video) {
          const vt = await readVideoGps(video)
          if (!vt?.samples.length)
            throw Error('视频没有可用的内嵌 GPS，请选择 DLAP 或 VBO')
          samples = vt.samples
          relativeTime = !!vt.meta.relativeTime
          lead = (vt.meta.startTime - (vt.meta.videoOrigin ?? vt.meta.startTime)) / 1000
        } else throw Error('请选择日志或带 GPS 的视频')
        if (video) url = videoObjectUrl(video)
        d = {
          ...params,
          videoShift: params.videoShift + lead,
          id,
          name: label,
          relativeTime,
          samples,
          src: url || undefined,
          duration: url ? await duration(url) : 0,
        }
      }
      if (ctl.signal.aborted) return
      if (!d.src) d.videoShift = 0
      if (
        !Object.values(params).every(Number.isFinite) ||
        Math.hypot(d.x, d.y) > 8 ||
        Math.abs(d.drift) > 2000
      )
        throw Error('请检查参数，平移最多 8 m，漂移最多 ±2000 ppm')
      if (Math.abs(d.clock) > 86400) throw Error('比赛时钟修正请控制在一天以内')
      save(d)
      url = ''
    } catch (e) {
      status(e instanceof Error ? e.message : '素材解析失败')
    } finally {
      if (url) URL.revokeObjectURL(url)
      wait(false)
    }
  }
  return (
    <div className="rh-shade">
      <section className="rh-card" role="dialog" aria-label="管理车手">
        <header>
          <h2>车手与素材</h2>
          <button onClick={close}>关闭</button>
        </header>
        <fieldset disabled={busy}>
          <div className="rh-chips">
            {groups.map(({ driver: d, runs }, i) => (
              <button
                key={d.id}
                aria-pressed={index === i}
                onClick={() => select(i)}
              >
                {d.name} · {runs.length} 圈
              </button>
            ))}
            <button
              aria-pressed={!current}
              onClick={() => select(groups.length)}
            >
              ＋ 新车手
            </button>
          </div>
          <label>
            车手名称
            <input
              placeholder={'车手 ' + (groups.length + 1)}
              value={name}
              maxLength={14}
              onChange={(e) => rename(e.target.value)}
            />
          </label>
          {!current && (
            <div key={index}>
              <label>
                GPS 日志
                <input
                  type="file"
                  accept={pickerAccept('.dlap,.vbo')}
                  onChange={(e) => pick(e.currentTarget, 'log')}
                />
              </label>
              <label>
                车载视频
                <input
                  type="file"
                  accept={pickerAccept(videoTypes)}
                  onChange={(e) => pick(e.currentTarget, 'video')}
                />
              </label>
              <small>
                可单独导入日志或带 GPS 的 GoPro、RaceHUD 视频。无定位的
                视频请配对外置日志。所有文件仅在本机读取。
              </small>
            </div>
          )}
          {(
            [
              ['videoShift', '视频偏移 · 秒'],
              ['x', '地图向右 · 米'],
              ['y', '地图向下 · 米'],
              ['clock', '比赛时钟修正 · 秒'],
              ['drift', '时钟漂移 · ppm'],
            ] as const
          ).map(([k, label]) => (
            <label key={k}>
              {label}
              <input
                type="number"
                step="any"
                aria-label={label}
                disabled={k === 'videoShift' && !(video || current?.src)}
                value={params[k]}
                onChange={(e) =>
                  change({ ...params, [k]: Number(e.target.value) })
                }
              />
            </label>
          ))}
          <small>
            视频偏移为 GPS
            首点对应的视频秒数，晚开机填负值。地图平移按俯视底图坐标修正。时钟只影响比赛回放，正值使记录时间向后移。
          </small>
          {msg && <output>{msg}</output>}
          <footer>
            {current && index > 0 && (
              <button onClick={() => remove(current.id)}>移除车手</button>
            )}
            {log && video && (
              <button onClick={() => read(true)}>自动对齐</button>
            )}
            <button className="ml-config" onClick={() => read(false)}>
              {current ? '保存校正' : '加入对比'}
            </button>
          </footer>
        </fieldset>
      </section>
    </div>
  )
}

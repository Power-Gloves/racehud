import type { Run } from '../tracks/sessions'
import { movieMargins } from './movieRange'
import { useEffect, useRef, useState } from 'react'
import type { Key, Shot } from './film'
import { useVideoSave } from '../components/VideoSave'
export function Movie({
  pair, distance, wholeLap,
  limit,
  start,
  end,
  keys,
  render,
  close,
}: {
  pair: Run[]
  distance: boolean
  wholeLap: boolean
  limit: number
  start: number
  end: number
  keys: Key[]
  render: (
    shot: Shot,
    signal: AbortSignal,
    update: (n: number) => void,
  ) => Promise<{ blob: Blob; filename: string }>
  close: () => void
}) {
  const [fps, setFps] = useState<30 | 60>(60)
  const [size, resize] = useState(1080),
    [portrait, vertical] = useState(false),
    [style, camera] = useState(keys.length >= 2 ? '关键帧' : '智能跟车')
  const [from, begin] = useState(+start.toFixed(3)),
    [to, finish] = useState(+end.toFixed(3))
  const margins = movieMargins(pair, distance)
  const [before, setBefore] = useState(Math.min(5, margins.before))
  const [after, setAfter] = useState(Math.min(5, margins.after))
  const buffered = wholeLap && from === 0 && Math.abs(to - limit) <= 0.0005
  const [busy, wait] = useState(false),
    [message, info] = useState(''),
    [percent, set] = useState(0)
  const task = useRef<AbortController>()
  const { saveVideo, saveDialog } = useVideoSave()
  const saving = !!saveDialog
  useEffect(() => () => task.current?.abort(), [])
  useEffect(() => {
    if (saving) return
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) return
      event.stopPropagation()
      if (!busy && !event.repeat && !event.defaultPrevented) close()
    }
    window.addEventListener('keydown', escape, true)
    return () => window.removeEventListener('keydown', escape, true)
  }, [busy, close, saving])
  async function go() {
    if (
      !(from >= 0 && to <= limit + 0.0005 && from < to && to - from >= 0.034)
    ) {
      info('请在回放范围内选择至少 0.034 秒的片段')
      return
    }
    const ctl = (task.current = new AbortController())
    info('')
    set(0)
    wait(true)
    try {
      const { releaseExport } = await import('../export/storage')
      const { blob, filename } = await render(
        { start: buffered ? -before : from, end: buffered ? limit + after : Math.min(limit, to), portrait, size, fps, style, keys },
        ctl.signal,
        set,
      )
      if (ctl.signal.aborted) {
        await releaseExport(blob)
        info('已取消导出')
      } else info(saveVideo(blob, filename, releaseExport) ?? '')
    } catch (e) {
      info(e instanceof Error ? e.message : '导出失败，请降低分辨率重试')
    } finally {
      wait(false)
    }
  }
  return (
    <div className="rh-shade">
      {saveDialog}
      <section className="rh-card" role="dialog" aria-label="三维导出">
        <header>
          <h2>导出三维对比</h2>
          <button disabled={busy} onClick={close}>
            关闭
          </button>
        </header>
        <fieldset disabled={busy}>
          <label>
            画幅
            <select onChange={(e) => vertical(e.target.value === '竖屏 9:16')}>
              <option>横屏 16:9</option>
              <option>竖屏 9:16</option>
            </select>
          </label>
          <label>
            分辨率
            <select value={size} onChange={(e) => resize(+e.target.value)}>
              <option value={720}>720p</option>
              <option value={1080}>1080p</option>
              <option value={2160}>4K</option>
            </select>
          </label>
          <label>
            帧率
            <select value={fps} onChange={(e) => setFps(e.target.value === '60' ? 60 : 30)}>
              <option value={30}>30 fps</option>
              <option value={60}>60 fps</option>
            </select>
          </label>
          <label>
            镜头
            <select value={style} onChange={(e) => camera(e.target.value)}>
              {[
                '智能跟车',
                '自动运镜',
                '无人机跟拍',
                '绕车环拍',
                '跟随 A',
                '跟随 B',
                '俯视',
                '全景',
                '关键帧',
              ].map((v) => (
                <option key={v} disabled={v === '关键帧' && keys.length < 2}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label>
            开始秒数
            <input
              type="number"
              step=".001"
              value={from}
              onChange={(e) => begin(+e.target.value)}
            />
          </label>
          <label>
            结束秒数
            <input
              type="number"
              step=".001"
              value={to}
              onChange={(e) => finish(+e.target.value)}
            />
          </label>
          {buffered && <>
            <label>
              过线前（秒）
              <input type="number" min={0} max={30} step={0.5} value={before}
                onChange={e => setBefore(Math.max(0, Math.min(margins.before, +e.target.value)))} />
            </label>
            <label>
              冲线后（秒）
              <input type="number" min={0} max={30} step={0.5} value={after}
                onChange={e => setAfter(Math.max(0, Math.min(margins.after, +e.target.value)))} />
            </label>
            <small>含缓冲共 {(before + limit + after).toFixed(3)} 秒。按两车连续 GPS 取值，过线前最多 {margins.before} 秒，冲线后最多 {margins.after} 秒。</small>
          </>}
          <small>
            范围 0 – {limit.toFixed(3)} 秒。MP4 · {fps} fps ·
            三维画面、双车小地图、速度与秒差，无原片和声音。4K 需要浏览器和硬件支持。
          </small>
          <small>
            已记录 {keys.length} 个镜头。可在不同时间点调整视角后点「＋
            关键帧」，记录两次后启用插值运镜。
          </small>
        </fieldset>
        {message && <output>{message}</output>}
        <footer>
          {busy ? (
            <>
              <progress max="1" value={percent} />
              {Math.round(percent * 100)}%
              <button onClick={() => task.current?.abort()}>取消导出</button>
            </>
          ) : (
            <button className="ml-config" onClick={go}>
              开始导出
            </button>
          )}
        </footer>
      </section>
    </div>
  )
}

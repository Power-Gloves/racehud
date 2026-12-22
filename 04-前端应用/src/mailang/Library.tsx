import { pickerAccept } from '../components/pickerAccept'
import { lapClock } from '../telemetry/session'
import { sectors } from '../tracks/sectors'
import { useMemo, useState } from 'react'
import { readScene, type SceneEntry, persist } from '../tracks/library'
import type { Layout } from '../tracks/sessions'
import { MiniMap } from './Instruments'
import { isChiyuan } from '../tracks/chiyuan'
import { VenuePreview, venues } from './VenuePreview'
import './library.css'
export function Library({
  picking,
  hasGps,
  best,
  onLog,
  reading,
  error,
  list,
  layouts,
  active,
  change,
  close,
}: {
  picking: boolean
  best?: number
  hasGps: boolean
  onLog?: (file: File) => Promise<void>
  reading: boolean
  error?: string | null
  list: SceneEntry[]
  layouts: Layout[]
  active?: Layout
  change: (entries: SceneEntry[], selection?: Layout) => void
  close: () => void
}) {
  const bends = useMemo(
    () =>
      layouts.map(
        (l) => sectors(l, 0).filter((s) => s.name.startsWith('T')).length,
      ),
    [layouts],
  )
  const [preview, setPreview] = useState<typeof venues[number]>()
  const [msg, info] = useState('')
  function save(entries: SceneEntry[], selection?: Layout) {
    try {
      persist(entries)
      change(
        entries,
        selection ??
          (entries.some((e) => e.layout === active) ||
          (active && layouts.includes(active) && !list.some((e) => e.layout === active))
            ? active
            : undefined),
      )
      info('已更新本浏览器的赛道库。')
    } catch {
      info('无法保存，请检查浏览器存储空间或隐私设置。')
    }
  }
  async function add(file: File) {
    try {
      if (!/\.json$/i.test(file.name)) throw Error('请选择 JSON 赛道文件')
      if (file.size > 500000) throw Error('请选择 500 KB 以内的赛道文件')
      const json = await file.text(),
        layout = readScene(json)
      if (layouts.some((l) => l.track.id === layout.track.id))
        throw Error('此 ID 已存在，请先备份并移除旧版本，或改用独立 ID')
      save([...list, { json, layout }], layout)
    } catch (e) {
      info(e instanceof Error ? e.message : '导入失败')
    }
  }
  return (
    <div className={picking ? 'rh-shade track-home' : 'rh-shade'}>
      <section
        className="rh-card track-library"
        role="dialog"
        aria-label="本地赛道库"
      >
        <header>
          <h2>赛道库</h2>
          {!picking && <button onClick={close}>完成</button>}
        </header>
        <div className="rh-chips">
          {onLog && (
            <label className="track-upload" title="拖入 DLAP / VBO 自动匹配赛道">
              {reading ? '读取中…' : '导入 GPS 日志'}
              <input
                type="file"
                accept={pickerAccept('.dlap,.vbo')}
                disabled={reading}
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) void onLog(file)
                  e.target.value = ''
                }}
              />
            </label>
          )}
          {hasGps && (
            <button
              onClick={() => {
                change(list)
                close()
              }}
            >
              自动匹配
            </button>
          )}
          <label className="track-upload track-add">
            导入赛道 JSON
            <input
              type="file"
              accept={pickerAccept('.json')}
              disabled={reading}
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) void add(file)
                e.target.value = ''
              }}
            />
          </label>
        </div>
        {onLog && error && <output>{error}</output>}
        <div className="track-list">
          {layouts.map((l, i) => {
            const grouped = isChiyuan(l.track)
            if (grouped && l.track.id !== (active && isChiyuan(active.track) ? active.track.id : 'chiyuan-02')) return null
            const name = grouped ? '赤鸢赛车场' : l.track.name
            const item = list.find((e) => e.layout === l)
            return (
              <div className="track-row" key={l.track.id}>
                <button
                  className="track-choice"
                  aria-label={name}
                  disabled={reading}
                  aria-pressed={l === active}
                  onClick={() => {
                    change(list, l)
                    if (!picking) close()
                  }}
                >
                  <span className="track-art"><MiniMap track={l.track} /></span>
                  <span>
                    <span className="track-origin" title={`版本 v${l.track.version}`}>
                      {item ? '本地' : '内置'} · {grouped ? '4 种布局' : l.track.layout === 'main' ? '主赛道' : l.track.layout}
                    </span>
                    <strong>{name}</strong>
                    <small>
                      {grouped && !hasGps ? '01 / 02 / 03 / 04' : (
                        <>{grouped ? l.track.name.slice(-2) : l.track.direction === 'forward' ? '正向' : '反向'} · {l.length.toFixed(0)} m · 约 {bends[i]} 弯</>
                      )}
                    </small>
                  </span>
                  <span className="track-enter">
                    {l === active ? '当前' : picking ? '进入 ›' : '选择 ›'}
                  </span>
                </button>
                {(item || (active === l && best != null)) && <div className="track-controls">
                  {item && <small>v{l.track.version}</small>}
                  {active === l && best != null && (
                    <span className="track-stat">
                      本节最快 {lapClock(best, 3)}
                    </span>
                  )}
                  {item ? (
                    <>
                      <button
                        onClick={() => {
                          const a = document.createElement('a')
                          a.href = URL.createObjectURL(
                            new Blob([item.json], { type: 'application/json' }),
                          )
                          a.download = l.track.id + '.json'
                          a.click()
                          setTimeout(() => URL.revokeObjectURL(a.href), 5000)
                        }}
                      >
                        备份
                      </button>
                      <button
                        onClick={() => {
                          if (confirm('从本浏览器移除 ' + l.track.name + '？'))
                            save(list.filter((e) => e !== item))
                        }}
                      >
                        移除
                      </button>
                    </>
                  ) : null}
                </div>}
              </div>
            )
          })}
          {venues.map(venue => (
            <div className="track-row" key={'preview-' + venue.id}>
              <button className="track-choice" aria-label={venue.name} disabled={reading}
                aria-haspopup="dialog" onClick={() => setPreview(venue)}>
                <span className="track-art"><MiniMap track={venue} /></span>
                <span>
                  <span className="track-origin">MyCarting · 三维模型</span>
                  <strong>{venue.name}</strong>
                  <small>约 {venue.length} m · {active?.track.source === 'model' && active.track.id === venue.id ? '本次已匹配' : 'GPS 自动匹配'}</small>
                </span>
                <span className="track-enter">预览 ›</span>
              </button>
            </div>
          ))}
        </div>
        {preview && <VenuePreview venue={preview} close={() => setPreview(undefined)} />}
        {msg && <output>{msg}</output>}
      </section>
    </div>
  )
}

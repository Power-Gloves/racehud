import { useState } from 'react'
import { readScene, type SceneEntry, persist } from '../tracks/library'
import type { Layout } from '../tracks/sessions'
export function Library({
  list,
  layouts,
  active,
  change,
  close,
}: {
  list: SceneEntry[]
  layouts: Layout[]
  active?: Layout
  change: (entries: SceneEntry[], selection?: Layout) => void
  close: () => void
}) {
  const [msg, info] = useState('')
  function save(entries: SceneEntry[], selection?: Layout) {
    try {
      persist(entries)
      change(entries, selection)
      info('已更新本浏览器的赛道库。')
    } catch {
      info('无法保存，请检查浏览器存储空间或隐私设置。')
    }
  }
  async function add(file: File) {
    try {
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
    <div className="rh-shade">
      <section className="rh-card" role="dialog" aria-label="本地赛道库">
        <header>
          <h2>赛道库</h2>
          <button onClick={close}>完成</button>
        </header>
        <small>
          新日志会按轨迹和方向自动匹配。多个布局重合时可点选，系统仍会检查 GPS
          是否匹配。
        </small>
        <div className="rh-chips">
          <button
            onClick={() => {
              change(list)
              close()
            }}
          >
            自动匹配
          </button>
        </div>
        {layouts.map((l) => {
          const item = list.find((e) => e.layout === l)
          return (
            <div className="rh-grid" key={l.track.id}>
              <button
                aria-pressed={l === active}
                onClick={() => {
                  change(list, l)
                  close()
                }}
              >
                {l.track.name}
              </button>
              <small>
                {l.track.layout} · {l.length.toFixed(0)} m
              </small>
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
              ) : (
                <small>内置</small>
              )}
            </div>
          )
        })}
        <label>
          导入赛道文件
          <input
            type="file"
            accept=".json"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) void add(file)
              e.target.value = ''
            }}
          />
        </label>
        <small>
          使用 RaceHUD 赛道
          JSON，包含地理原点、方向、中心线和两侧半宽。航拍图需要先标定。只保存赛道几何，不保存车手日志或视频。
        </small>
        {msg && <output>{msg}</output>}
      </section>
    </div>
  )
}

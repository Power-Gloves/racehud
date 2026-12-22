import { localFrame, type Track } from './coordinates'
import { smoothSections } from './geometry'
import { compileTrack } from './matcher'
import { isChiyuan } from './chiyuan'

const key = 'racehud.scenes.v1'
export function readScene(json: string) {
  if (json.length > 500000) throw Error('赛道文件太大，请使用精简后的断面数据')
  const s = JSON.parse(json)
  if (
    s?.format !== 'racehud-track-1' ||
    typeof s.id !== 'string' ||
    !/^[a-z0-9_-]{1,48}$/.test(s.id) ||
    s.id === 'mailang' ||
    s.id === 'wenzhou' ||
    s.id === 'supermali' ||
    /^chiyuan-0[1-4]$/.test(s.id) ||
    typeof s.name !== 'string' ||
    !s.name.trim() ||
    s.name.length > 40 ||
    typeof s.version !== 'string' ||
    !s.version ||
    typeof s.layout !== 'string' ||
    !s.layout ||
    !['forward', 'reverse'].includes(s.direction) ||
    !['aerial', 'survey'].includes(s.source)
  )
    throw Error('赛道信息不完整或格式不支持')
  if (
    !Array.isArray(s.sections) ||
    s.sections.length < 8 ||
    s.sections.length > 3000
  )
    throw Error('赛道需要 8 至 3000 个断面')
  const f = localFrame(s.origin)
  const points = s.sections.map((row: unknown) => {
    if (!Array.isArray(row) || row.length !== 4 || !row.every(Number.isFinite))
      throw Error('断面数据无效')
    const [x, y, left, right] = row
    if (
      Math.hypot(x, y) > 1500 ||
      Math.min(left, right) < 1 ||
      Math.max(left, right) > 18
    )
      throw Error('请核对局部坐标与道路半宽，单位为米')
    return { x, y, left, right }
  }) as Track['sections']
  let length = 0
  for (const [i, a] of points.entries()) {
    const b = points[(i + 1) % points.length]
    const len = Math.hypot(a.x - b.x, a.y - b.y)
    if (len < 0.15 || len > 100) throw Error('断面距离过短或过长，首尾无需重复')
    length += len
  }
  if (length < 100 || length > 5000)
    throw Error('赛道长度应在 100 至 5000 米之间')
  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y)
  const x = (Math.min(...xs) + Math.max(...xs)) / 2,
    y = (Math.min(...ys) + Math.max(...ys)) / 2
  const track: Track = {
    id: s.id,
    version: s.version,
    name: s.name,
    layout: s.layout,
    direction: s.direction,
    source: s.source,
    frame: {
      origin: f.origin,
      project(fix) {
        const p = f.project(fix)
        return { x: p.x - x, y: p.y - y }
      },
    },
    sections: smoothSections(
      points.map((p) => ({ ...p, x: p.x - x, y: p.y - y })),
      Math.ceil(length / 0.45),
    ),
  }
  return compileTrack(track)
}
export function stored() {
  try {
    const entries: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(entries)
      ? entries.flatMap((json) => {
          try {
            return [{ json: String(json), layout: readScene(json) }]
          } catch {
            return []
          }
        })
      : []
  } catch {
    return []
  }
}
export type SceneEntry = ReturnType<typeof stored>[number]
export function persist(entries: SceneEntry[]) {
  localStorage.setItem(key, JSON.stringify(entries.map((e) => e.json)))
}
export function extent(track: Track) {
  if (isChiyuan(track)) return { width: 254, depth: 186 }
  if (track.id === 'mailang') return { width: 284, depth: 161 }
  const reach = (key: 'x' | 'y') =>
    2 *
    Math.max(
      ...track.sections.map(
        (p) => Math.abs(p[key]) + Math.max(p.left, p.right) + 22,
      ),
    )
  return { width: Math.max(90, reach('x')), depth: Math.max(90, reach('y')) }
}

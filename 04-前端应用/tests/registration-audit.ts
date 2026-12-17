import assert from 'node:assert/strict'
import { localFrame } from '../src/tracks/coordinates'
import { identify, defaultDevice } from '../src/tracks/catalog'
import { locate } from '../src/tracks/position'
import { prepareReplay } from '../src/mailang/replay'
// 只读诊断。合成案例使用麦浪模型坐标，实际日志仅统计采样和相对平移。
import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { parseDlap } from '../src/telemetry/dlap'
import { deriveLaps } from '../src/telemetry/laps'
import { getComparableLaps } from '../src/telemetry/lapCompare'
import { registerLaps } from '../src/mailang/registration'
import { road, isMailang } from '../src/tracks/mailang'
import type { Sample } from '../src/types'

function route(dx = 0, dy = 0, local = false) {
  return {
    samples: road.map(([x, y], i) => {
      const f = local ? Math.max(0, 1 - Math.abs(i - 150) / 20) : 1
      const u = x - 2080.98 + 15 * dx * f,
        v = y - 1894.28 + 15 * dy * f
      const det = 15.07258 * 14.8641 + 0.22339 * 0.13298
      return {
        t: i * 200,
        lng: 114.042612 + (14.8641 * u + 0.22339 * v) / det / 90950,
        lat: 35.305925 - (15.07258 * v - 0.13298 * u) / det / 110950,
      } as Sample
    }),
  }
}
const norm = (p?: { x: number; y: number }) => Math.hypot(p?.x ?? 0, p?.y ?? 0)
const ref = Array.from({ length: 6 }, () => route())
const shifted = Array.from({ length: 6 }, () => route(1))
const local = route(1, 0, true)
for (const [label, group] of Object.entries({
  single: [...ref, shifted[0]],
  common: shifted,
  local: [...ref, local],
  twoGroups: [...ref, ...shifted],
  majority: [ref[0], ...shifted],
  insufficient: [
    ref[0],
    shifted[0],
    ...Array.from({ length: 3 }, () => ({ samples: [] })),
  ],
})) {
  const result = registerLaps(group)
  const dx = group.map((l) => +(result.get(l.samples)?.x ?? 0).toFixed(3))
  console.log(label, dx.join(','))
}
function quantile(a: number[], q: number) {
  const b = a.filter(Number.isFinite).sort((x, y) => x - y)
  return b[Math.floor(q * (b.length - 1))]
}
async function audit(file: string) {
  const bytes = readFileSync(file)
  const raw = await parseDlap(
    bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength,
    ) as ArrayBuffer,
  )
  const s = raw.samples
  const dt = s.slice(1).map((p, i) => p.t - s[i].t)
  const laps = getComparableLaps(
    s,
    deriveLaps(s).laps,
    1e6,
    raw.meta.startTime,
    0,
    0,
  )
  const a = s.map((p) => p.accuracy ?? NaN)
  console.log(basename(file), {
    samples: s.length,
    laps: laps.length,
    medianMs: quantile(dt, 0.5),
    gaps: dt.filter((t) => t > 500).length,
    accuracy: [0, 0.5, 0.95, 1].map((q) => quantile(a, q)),
    sats: [0, 0.5, 1].map((q) =>
      quantile(
        s.map((p) => p.sats),
        q,
      ),
    ),
    mailang: isMailang(s),
  })
  const original = JSON.stringify(s)
  const local = locate(s, localFrame(s[0]), defaultDevice)
  let identified = 0,
    hits = 0,
    total = 0,
    unknown = 0,
    ambiguous = 0
  const runs = new Map()
  for (const { samples } of laps) {
    const layout = identify(samples)
    if (!layout) continue
    identified++
    const replay = prepareReplay(samples, layout)
    runs.set(samples, replay.points)
    for (const m of replay.matches) {
      total++
      if (!m) unknown++
      else if (m.status === 'ambiguous') ambiguous++
      else hits++
    }
  }
  assert.equal(JSON.stringify(s), original)
  console.log('independent', {
    identified,
    hits,
    total,
    unknown,
    ambiguous,
    skipped: local.skipped,
    repaired: local.points.filter((p) => p.quality === 'repaired').length,
    segments: local.points.at(-1)?.segment + 1,
  })
  const valid = laps.filter((l) => isMailang(l.samples))
  if (valid.length < 10) return
  const full = registerLaps(valid)
  const changes: number[] = [],
    pairs: number[] = []
  const selected = [12, 20, 24]
  const report = new Map(selected.map((n) => [n, [] as number[]]))
  for (let i = 0; i + 5 <= valid.length; i++) {
    const part = valid.slice(i, i + 5)
    const subset = registerLaps(part)
    const offsets: { x: number; y: number }[] = []
    for (const { samples, lap } of part) {
      const layout = identify(samples)
      assert.ok(layout)
      assert.deepEqual(prepareReplay(samples, layout).points, runs.get(samples))
      const a = full.get(samples),
        b = subset.get(samples)
      const delta = {
        x: (a?.x ?? 0) - (b?.x ?? 0),
        y: (a?.y ?? 0) - (b?.y ?? 0),
      }
      changes.push(norm(delta))
      report.get(lap.lapNum)?.push(norm(delta))
      for (const p of offsets)
        pairs.push(norm({ x: p.x - delta.x, y: p.y - delta.y }))
      offsets.push(delta)
    }
  }
  console.log('examples', report)
  console.log(
    'pair changes',
    pairs.length,
    [0.5, 0.95, 1].map((q) => quantile(pairs, q)),
  )
  console.log('legacy 5-lap windows vs all', {
    laps: valid.length,
    comparisons: changes.length,
    median: quantile(changes, 0.5),
    p95: quantile(changes, 0.95),
    max: quantile(changes, 1),
  })
}
async function main() {
  for (const file of process.argv.slice(2)) await audit(file)
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})

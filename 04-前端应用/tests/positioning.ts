import assert from 'node:assert/strict'
import type { Sample } from '../src/types'
import { localFrame, type Track } from '../src/tracks/coordinates'
import { compileTrack } from '../src/tracks/matcher'
import { locate } from '../src/tracks/position'
import { identify, defaultDevice } from '../src/tracks/catalog'
import { prepareReplay } from '../src/mailang/replay'
import { registerLaps } from '../src/mailang/registration'
function test(name: string, run: () => void) {
  run()
  console.log('通过：' + name)
}
const sample = (x: number, y = 0, t = x * 100) =>
  ({ lng: x, lat: y, t, speed: 36 }) as Sample
const frame = {
  origin: { lat: 0, lng: 0 },
  project: (s: { lat: number; lng: number }) => ({ x: s.lng, y: s.lat }),
}
const track: Track = {
  id: 'synthetic',
  version: '1',
  layout: 'loop',
  direction: 'forward',
  name: 'fixture',
  frame,
  source: 'survey',
  sections: [
    [0, 0],
    [60, 0],
    [60, 8],
    [0, 8],
  ].map(([x, y]) => ({ x, y, left: 2, right: 3 })),
}
const compiled = compileTrack(track)
const run = (s: Sample[]) => locate(s, frame, defaultDevice).points
test('局部米制坐标的方向和比例', () => {
  const f = localFrame({ lat: 0, lng: 0 })
  const p = f.project({ lat: 0.001, lng: 0.001 })
  assert.ok(Math.abs(p.x - 111.319) < 0.01 && Math.abs(p.y + 110.574) < 0.01)
})
test('多车平行走线和单车结果独立，世界坐标不吸附', () => {
  const a = [sample(6, 1), sample(7, 1), sample(8, 1)]
  const before = JSON.stringify(a)
  const first = prepareReplay(a, compiled)
  const second = prepareReplay(
    a.map((s) => ({ ...s, lat: s.lat + 1 })),
    compiled,
    undefined,
    { vehicleId: 'b', deviceId: 'b' },
  )
  assert.deepEqual(first.points, prepareReplay(a, compiled).points)
  assert.equal(first.matches[1]!.d - second.matches[1]!.d, 1)
  assert.equal(second.points[1].y, 2)
  assert.equal(JSON.stringify(a), before)
})
test('设备时钟漂移、天线及已知平移可独立标定', () => {
  const p = locate([sample(9), sample(10), sample(11)], frame, {
    ...defaultDevice,
    antenna: { forward: 1, right: 0.2 },
    translation: { x: 2, y: 3 },
    clock: { epochMs: 0, offsetMs: 100, driftPpm: 100 },
  }).points[1]
  assert.equal(p.x, 11)
  assert.equal(p.y, 2.8)
  assert.equal(p.t, 1000)
  assert.equal(p.eventTime, 1100.1)
})
test('孤立跳点修复，重复时间和无效坐标跳过，长断采不生成尾迹', () => {
  const s = [
    sample(1),
    sample(45, 0, 200),
    sample(3),
    sample(3),
    sample(NaN),
    sample(12),
    sample(13),
  ]
  const p = prepareReplay(s, compiled)
  assert.equal(p.points.length, 5)
  assert.equal(p.points[1].x, 2)
  assert.equal(p.points[1].quality, 'repaired')
  for (const m of ['原始', '平滑', '柔顺'] as const) {
    const at = p.path(m)
    assert.equal(at(600), undefined)
    assert.equal(at(1250)?.start, 1200)
  }
})
test('相邻反向直道按方向消歧，保留越界与无法匹配的观测', () => {
  const hits = compiled.match(
    run([sample(20, 5), sample(21, 5), sample(22, 5)]),
  )
  assert.equal(hits[1]?.s, 21)
  assert.equal(hits[1]?.d, -5)
  assert.equal(hits[1]?.status, 'outside')
  assert.equal(compiled.match(run([sample(20, 4)]))[0]?.status, 'ambiguous')
  assert.equal(compiled.match(run([sample(20, 40)]))[0], undefined)
})
test('沿程坐标闭合，跨越零点后连续匹配', () => {
  const h = compiled.match(
    run([
      sample(0, 2, 0),
      sample(0, 1, 100),
      sample(0, 0, 200),
      sample(1, 0, 300),
    ]),
  )
  assert.deepEqual(
    h.map((p) => p?.s),
    [134, 135, 0, 1],
  )
})
test('识别整圈，拒绝反向、重叠候选和局部直道', () => {
  const samples = Array.from({ length: 136 }, (_, i) =>
    sample(
      i <= 60 ? i : i < 68 ? 60 : i < 128 ? 128 - i : 0,
      i <= 60 ? 0 : i < 68 ? i - 60 : i < 128 ? 8 : 136 - i,
      i * 100,
    ),
  )
  assert.equal(identify(samples, [compiled]), compiled)
  assert.equal(identify(samples, [compiled, compiled]), undefined)
  assert.equal(identify(samples.slice(0, 50), [compiled]), undefined)
  assert.equal(
    identify(
      samples.reverse().map((s, i) => ({ ...s, t: i * 100 })),
      [compiled],
    ),
    undefined,
  )
})
test('无效断面及不足五圈有效样本拒绝校正', () => {
  assert.throws(() =>
    compileTrack({
      ...track,
      sections: [...track.sections, track.sections[0]],
    }),
  )
  assert.equal(
    registerLaps(Array.from({ length: 5 }, () => ({ samples: [] }))).size,
    0,
  )
})

import { progress, sameGate, compareAt } from '../src/tracks/comparison'

function fixture(ms: number) {
  const lap = {
    lapNum: 1,
    startT: 0,
    endT: 10 * ms,
    lapTime: ms / 100,
    isBest: false,
    isCurrent: false,
  }
  const point = run([sample(0), sample(1)])[0]
  const pts = Array.from({ length: 11 }, (_, i) => ({ ...point, t: i * ms }))
  const matches = pts.map((_, i) => ({
    s: (36 + 4 * i) % 40,
    d: 0,
    edge: 0,
    status: 'inside' as const,
  }))
  return { lap, pts, matches, axis: progress(lap, 40, pts, matches)! }
}
test('双车跨过赛道原点后按同一沿程比较，交换车序后秒差反号', () => {
  const a = fixture(400).axis,
    b = fixture(500).axis
  assert.ok(sameGate(a, b))
  assert.equal(compareAt(a, b, 0, false).delta, 0)
  assert.equal(compareAt(a, b, 2, false).gap, 4)
  assert.deepEqual(compareAt(a, b, 2, true), {
    times: [2, 2.5],
    s: 20,
    delta: 0.5,
    gap: 0,
  })
  assert.equal(compareAt(b, a, 2.5, true).delta, -0.5)
  assert.deepEqual(compareAt(a, b, 5, false), {
    times: [4, 5],
    s: 40,
    delta: 1,
    gap: 0,
  })
})
test('计时线不一致、断采、歧义和时间倒退均不得参与双车同步', () => {
  const { lap, pts, matches, axis } = fixture(400)
  assert.ok(!sameGate(axis, { ...axis, origin: 20 }))
  assert.ok(
    !progress(
      lap,
      40,
      pts.map((p, i) => (i === 4 ? { ...p, segment: 1 } : p)),
      matches,
    ),
  )
  assert.ok(
    !progress(
      lap,
      40,
      pts,
      matches.map((m, i) => (i === 5 ? { ...m, status: 'ambiguous' } : m)),
    ),
  )
  pts[4].t = pts[3].t
  assert.ok(!progress(lap, 40, pts, matches))
})
import { readScene, extent } from '../src/tracks/library'
import {
  validRuns,
  driverLaps,
  zero,
  gpsOnly,
  eventMs,
  type Driver,
  type Run,
} from '../src/tracks/sessions'
import { race, passes } from '../src/tracks/race'
import { sectors, review } from '../src/tracks/sectors'
import { catalog } from '../src/tracks/catalog'
const demo = {
  format: 'racehud-track-1',
  id: 'fixture',
  version: '1',
  layout: 'main',
  name: '测试',
  source: 'survey',
  direction: 'forward',
  origin: { lat: 0, lng: 0 },
  sections: Array.from({ length: 60 }, (_, i) => [
    70 * Math.cos((i * Math.PI) / 30),
    40 * Math.sin((i * Math.PI) / 30),
    4,
    4,
  ]),
}
const custom = readScene(JSON.stringify(demo))
const start = 1700000000000
const make = (id: string, step: number, clock = 0): Driver => ({
  ...zero,
  id,
  name: id,
  clock,
  duration: 0,
  samples: Array.from({ length: 1300 }, (_, i) => {
    const k = ((i - 10) * Math.PI) / 180
    return {
      ...sample(
        (70 * Math.cos(k)) / 111319,
        (-40 * Math.sin(k)) / 110574,
        start + i * step,
      ),
      distance: i,
      speed: 36,
    }
  }),
})
const aDriver = make('a', 100),
  bDriver = make('b', 120),
  cDriver = make('c', 110, 1)
const makeRuns = (d: Driver) =>
  validRuns(driverLaps(d, custom, 0), custom, '柔顺', d)
const aRuns = makeRuns(aDriver),
  bRuns = makeRuns(bDriver),
  cRuns = makeRuns(cDriver)
test('自定义场地可复用，方向和范围校验防止错配', () => {
  assert.equal(identify(aDriver.samples, [...catalog, custom]), custom)
  assert.equal(identify(aDriver.samples), undefined)
  assert.ok(extent(custom.track).width > 160)
  assert.throws(() => readScene(JSON.stringify({ ...demo, id: 'mailang' })))
  assert.throws(() =>
    readScene(
      JSON.stringify({
        ...demo,
        sections: [...demo.sections, demo.sections[0]],
      }),
    ),
  )
  assert.throws(() =>
    readScene(
      JSON.stringify({
        ...demo,
        sections: demo.sections.map((a) => [a[0], a[1], 0, 1]),
      }),
    ),
  )
})
test('仅 GPS 与独立设备重新过线，视频偏移不修改 GPS 时间', () => {
  assert.equal(aRuns.length, 3)
  assert.equal(gpsOnly(aDriver.samples, [custom]).length, 3)
  assert.equal(
    gpsOnly(aDriver.samples.slice(0, 100), [custom])[0].lap.lapNum,
    0,
  )
  const d = { ...aDriver, src: 'test', duration: 68, videoShift: -5 }
  const clipped = driverLaps(d, custom, 0)
  assert.equal(clipped.length, 1)
  assert.ok(Math.abs(clipped[0].videoStartSec - 32) < 0.01)
  assert.equal(clipped[0].lap.startT, aRuns[1].item.lap.startT)
  assert.equal(
    eventMs({ ...d, drift: 100, clock: 2 }, start + 10000),
    start + 12001,
  )
})
test('纯 GPS 自动起点改用赛道计时线，保留设备和手工分圈', () => {
  const shifted = aDriver.samples.map((s, i) => ({
    ...s,
    lapNum: Math.floor((i + 260) / 360),
    lapTimeInLap: ((i + 260) % 360) * 100,
  }))
  assert.equal(gpsOnly(shifted, [custom])[0].lap.startT, start + 10000)
  const fixed = gpsOnly(shifted, [custom], true)
  assert.equal(fixed.length, 3)
  assert.ok(Math.abs(fixed[0].lap.startT - start - 1000) < 1)
  assert.equal(
    gpsOnly(shifted.slice(50), [custom], true)[0].lap.startT,
    fixed[1].lap.startT,
  )
})
test('分段覆盖整圈，损失之和还原圈速差，理论成绩按车手隔离', () => {
  const sections = sectors(custom, 0)
  assert.ok(sections.some((t) => t.direction === '右弯'))
  assert.equal(sections[0].start, 0)
  assert.equal(sections[sections.length - 1].end, custom.length)
  sections.slice(1).forEach((s, i) => assert.equal(sections[i].end, s.start))
  const data = review(sections, [aRuns[0], bRuns[0]], [...aRuns, ...bRuns])
  assert.ok(Math.abs(data.rows.reduce((v, r) => v + r.delta, 0) - 7.2) < 0.001)
  assert.ok(Math.abs(data.theory[0] - 36) < 0.001)
  assert.ok(Math.abs(data.theory[1] - 43.2) < 0.001)
})
const grid = (...all: Run[][]) => all.map((runs) => ({ runs, first: 0 }))
test('多车只在共同 UTC 时段回放，跨圈排名连续，拒绝错日及缺少时间基准', () => {
  const r = race(grid(aRuns, bRuns, cRuns))
  assert.ok(r.duration)
  assert.equal(r.rank(45)[0].index, 0)
  assert.equal(r.state(45)[0].lap, 1)
  assert.ok(r.state(45)[0].meters > custom.length)
  assert.equal(r.state(0)[2].meters, 0)
  assert.ok(
    race(grid(aRuns, makeRuns({ ...bDriver, relativeTime: true }))).error,
  )
  assert.ok(race(grid(aRuns, makeRuns({ ...bDriver, clock: 86400 }))).error)
  assert.ok(race(grid([aRuns[0], aRuns[2]], bRuns)).truncated)
})
test('确认持续换位并忽略并排噪声', () => {
  const r = race(grid(makeRuns({ ...aDriver, clock: 3 }), bRuns))
  assert.ok(r.duration)
  const changes = passes(r)
  assert.equal(changes.length, 1)
  assert.equal(changes[0].winner, 0)
  const tie = race(grid(aRuns, makeRuns({ ...aDriver, clock: 0.01 })))
  assert.ok(tie.duration)
  assert.equal(passes(tie).length, 0)
})

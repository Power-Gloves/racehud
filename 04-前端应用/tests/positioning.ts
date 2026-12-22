import { overviewBounds, overviewPose } from '../src/mailang/overview'
import { kerbWidth } from '../src/mailang/wenzhou'
import assert from 'node:assert/strict'
import type { Sample } from '../src/types'
import { localFrame, type Track } from '../src/tracks/coordinates'
import { compileTrack } from '../src/tracks/matcher'
import { locate } from '../src/tracks/position'
import { catalog, identify, defaultDevice } from '../src/tracks/catalog'
import { prepareReplay } from '../src/mailang/replay'
import { videoSectors } from '../src/tracks/videoSectors'
import { analysisAt } from '../src/telemetry/lapAnalysis'
import { plotRange, plotSections, plotWindow, scaleLimits, signed } from '../src/telemetry/comparePlot'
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
test('终点插值投在同一顶点时保留过线时间，拒绝停滞和倒退', () => {
  const { lap, pts, matches } = fixture(400)
  const withTail = (ms: number, ds: number) =>
    progress(
      { ...lap, endT: lap.endT + ms, lapTime: lap.lapTime + ms / 1000 },
      40,
      [...pts, { ...pts[10], t: lap.endT + ms }],
      [...matches, { ...matches[10], s: matches[10].s + ds }],
    )
  assert.equal(withTail(10, 0)?.timeAt(40), 4.01)
  assert.ok(!withTail(100, 0))
  assert.ok(!withTail(10, -0.1))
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
  device,
  validRuns,
  driverLaps,
  zero,
  gpsOnly,
  eventMs,
  type Driver,
  type Run,
} from '../src/tracks/sessions'
import { race, passes } from '../src/tracks/race'
import { sectors, review, sectorAt, lapPeak } from '../src/tracks/sectors'
import { catalog } from '../src/tracks/catalog'
import { chiyuan, branchMatch } from '../src/tracks/chiyuan'
import { sessionTranslation } from '../src/mailang/chiyuanCalibration'
test('赤鸢航拍宽度与校正隔离', () => {
  for (const layout of catalog) {
    assert.equal(sessionTranslation([], layout), undefined)
    if (!chiyuan.includes(layout.track)) continue
    const road = layout.track.sections
    assert.ok(Math.abs(road[0].left + road[0].right - 10.4) < 0.01)
    const diagonal = road.filter(
      (p) => Math.abs(p.x - 64) < 4 && Math.abs(p.y - 32) < 4,
    )
    assert.ok(diagonal.length > 5)
    for (const p of diagonal) assert.ok(Math.abs(p.left + p.right - 8.8) < 0.02)
    // 日间航拍回程直道，按法向还原两侧边界。只测总宽度无法检出整条路横移。
    for (const [u, top, bottom] of [
      [800, 557.75, 601],
      [850, 561.75, 604.5],
      [900, 565.5, 608.25],
    ]) {
      const p = road.find((s) => Math.abs(s.x * 5 + 570 - u) < 1.1 && s.y > 50)
      assert.ok(p)
      const v = p.y * 5 + 300
      const scale = 5 * Math.hypot(1, 0.075)
      assert.ok(Math.abs(v - p.right * scale - top) < 0.75)
      assert.ok(Math.abs(v + p.left * scale - bottom) < 0.75)
    }
    for (const [v, left, right] of [
      [300, 376.75, 424.75],
      [330, 362.25, 410.75],
      [350, 353, 401.25],
    ]) {
      const p = road.find(
        (s) => Math.abs(s.y * 5 + 300 - v) < 1 && Math.abs(s.x + 36) < 7,
      )
      assert.ok(p)
      const u = p.x * 5 + 570
      const scale = 5 * Math.hypot(1, 0.47)
      assert.ok(Math.abs(u - p.left * scale - left) < 1)
      assert.ok(Math.abs(u + p.right * scale - right) < 1)
    }
  }
})
import { shoulders } from '../src/mailang/chiyuan'
test('赤鸢只修正跨路段一致的整圈漂移，局部压肩和重分圈保留场次值', () => {
  const track = chiyuan[1]
  const road = track.sections,
    n = road.length
  const width = shoulders(track)
  const layout = {
    ...compileTrack(track),
    match(points: ReturnType<typeof locate>['points']) {
      const lap = Math.floor(points[0].t / 16000) + 1
      return points.map((_, bin) => {
        const i = Math.round(((bin + 0.5) * n) / 160)
        const a = road[i - 1],
          b = road[i + 1]
        const dx = b.x - a.x,
          dy = b.y - a.y
        const drift = lap === 6 || (lap === 5 && bin < 40)
        const offset = ((drift ? -1 : 0) * dy + 1.4 * dx) / Math.hypot(dx, dy)
        const edge = width(i, 1) * 0.5 - 0.55 + offset
        return {
          s: (layout.length * (bin + 0.5)) / 160,
          d: road[i].left + edge,
          edge,
          status: 'inside' as const,
        }
      })
    },
  }
  const log = Array.from({ length: 960 }, (_, i) => ({
    ...sample(0, 0, i * 100),
    ...track.frame.origin,
    lapNum: 1 + Math.floor(i / 160),
  }))
  const lap = {
    ...fixture(400).lap,
    lapNum: 6,
    startT: 80000,
    endT: 96000,
    lapTime: 16,
  }
  const base = sessionTranslation(log, layout)!
  assert.ok(base)
  assert.ok(sessionTranslation(log, layout, lap)!.x > base.x + 0.6)
  assert.equal(sessionTranslation(log, layout, { ...lap, startT: 81000 }), base)
  assert.equal(
    sessionTranslation(log, layout, {
      ...lap,
      lapNum: 5,
      startT: 64000,
      endT: 80000,
    }),
    base,
  )
  assert.equal(sessionTranslation(log, catalog[0], lap), undefined)
})
test('赤鸢缓慢漂移按采样时钟校正，不改原始数据，断采和手动标定优先', () => {
  const track = chiyuan[1],
    road = track.sections,
    n = road.length
  const width = shoulders(track)
  const compiled = compileTrack(track)
  const layout = {
    ...compiled,
    match(points: ReturnType<typeof locate>['points']) {
      const moving = points[0].t === 160000
      return points.map((_, bin) => {
        const i = Math.round(((bin + 0.5) * n) / 160)
        const a = road[i - 1],
          b = road[i + 1]
        const dx = b.x - a.x,
          dy = b.y - a.y
        const y = moving ? 0.1 + (1.6 * bin) / 159 : 2.2
        const edge = width(i, 1) * 0.5 - 0.55 + (y * dx) / Math.hypot(dx, dy)
        return {
          s: (compiled.length * (bin + 0.5)) / 160,
          d: road[i].left + edge,
          edge,
          status: 'inside' as const,
        }
      })
    },
  }
  const samples = Array.from({ length: 960 }, (_, i) => ({
    ...sample(0, 0, i * 500),
    ...track.frame.origin,
    lapNum: 1 + Math.floor(i / 160),
  }))
  const lap = {
    ...fixture(400).lap,
    lapNum: 3,
    startT: 160000,
    endT: 239500,
    lapTime: 79.5,
  }
  const driver = { ...zero, samples, id: 'drift', name: 'drift', duration: 480 }
  const original = JSON.stringify(samples)
  const auto = device(driver, layout, lap)
  const at = auto.translation.at
  assert.ok(at)
  assert.ok(Math.abs(at(lap.startT).y - 0.1) < 0.25)
  assert.ok(Math.abs(at(lap.endT).y - 1.7) < 0.25)
  const subset = samples.slice(320, 480)
  const corrected = locate(subset, track.frame, auto).points
  const raw = locate(subset, track.frame, defaultDevice).points
  corrected.forEach((p, i) => {
    assert.equal(p.t, raw[i].t)
    assert.equal(p.y, raw[i].y + at(p.t).y)
  })
  assert.equal(JSON.stringify(samples), original)
  assert.equal(device(driver, layout).translation.at, undefined)
  assert.deepEqual(device({ ...driver, x: 1 }, layout, lap).translation, {
    x: 1,
    y: 0,
  })
  const gap = samples.map((p, i) => (i === 400 ? { ...p, t: p.t + 100 } : p))
  assert.equal(sessionTranslation(gap, layout, lap)?.at, undefined)
})
test('赤鸢四布局保留直道缺口、计时线连续宽板和错位斜道板', () => {
  for (const track of chiyuan) {
    const w = shoulders(track)
    const sample = (u: number, v: number, side: number) => {
      const distance = (p: { x: number; y: number }) =>
        Math.hypot(p.x * 5 + 570 - u, p.y * 5 + 300 - v)
      const i = track.sections.reduce(
        (best, p, j, road) => (distance(p) < distance(road[best]) ? j : best),
        0,
      )
      return w(i, side)
    }
    for (const side of [-1, 1]) {
      assert.ok(sample(410, 117, side) > 2)
      assert.equal(sample(600, 132, side), 0)
      assert.ok(sample(394, 317, side) > 1.5)
    }
    assert.ok(w(0, 1) > 2)
    assert.equal(w(0, 1), w(track.sections.length - 1, 1))
    assert.ok(sample(360, 389, 1) > 1.5)
    assert.equal(sample(360, 389, -1), 0)
    assert.ok(sample(386.5, 330, -1) > 1.85)
    assert.ok(sample(419.5, 260, -1) > 1.85)
    assert.equal(sample(368.5, 368, -1), 0)
    assert.ok(sample(999, 536, -1) < 1 && sample(999, 536, -1) > 0.8)
    assert.ok(sample(999, 536, 1) > 1.8)
    if (track === chiyuan[2] || track === chiyuan[3]) {
      const apex = sample(660, 340, -1)
      const exit = sample(672, 356, -1)
      assert.ok(apex > 1 && exit > 0 && exit < apex)
      assert.equal(sample(680, 372, -1), 0)
    }
  }
})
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
test('赤鸢四种布局分别通过两个分岔，公共直道不触发识别', () => {
  for (const track of chiyuan) {
    const section = track.sections
    assert.equal(branchMatch(track, section.slice(0, 30)), false)
    assert.deepEqual(
      chiyuan.filter((t) => branchMatch(t, section.slice())),
      [track],
    )
    for (const [i, a] of section.entries()) {
      const b = section[(i + 1) % section.length]
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 0.5)
      assert.ok(a.left >= 4 && a.right >= 4)
    }
    assert.throws(() => readScene(JSON.stringify({ ...demo, id: track.id })))
  }
})
import { supermali, maliKerb } from '../src/tracks/supermali'
test('超级马力多段一致漂移平滑校正，独立走线与手动定位保留', () => {
  const layout = catalog.find((l) => l.track === supermali)!
  const road = supermali.sections
  const origin = supermali.frame.origin
  const east = supermali.frame.project({ ...origin, lng: origin.lng + 1 }).x
  const south = supermali.frame.project({ ...origin, lat: origin.lat - 1 }).y
  const samples = Array.from({ length: 6 * 584 }, (_, i) => {
    const lapNum = 1 + Math.floor(i / 584)
    const j = i % 584
    const p = road[j * 4]
    // 第三圈前半段持续漂移，第四圈只改变一个弯的走线。
    const drift =
      lapNum === 3
        ? Math.min(1, Math.max(0, (332 - j) / 80))
        : Number(lapNum === 4 && j > 100 && j < 145)
    return {
      ...sample(
        origin.lng + (p.x - 0.45 * drift) / east,
        origin.lat - (p.y + 0.75 * drift) / south,
        i * 100,
      ),
      lapNum,
      speed: 57,
    }
  })
  const lap = (n: number) => ({
    ...fixture(400).lap,
    lapNum: n,
    startT: (n - 1) * 58400,
    endT: n * 58400,
    lapTime: 58.4,
  })
  const driver = { ...zero, samples, id: 'test', name: 'test', duration: 350.4 }
  const { at } = device(driver, layout, lap(3)).translation
  assert.ok(at)
  const start = lap(3).startT
  assert.ok(Math.abs(at(start).x - 0.45) < 0.15)
  assert.ok(Math.abs(at(start).y + 0.75) < 0.15)
  assert.ok(Math.abs(at(lap(3).endT).y) < 0.05)
  for (let t = start; t < lap(3).endT; t += 100) {
    const a = at(t),
      b = at(t + 100)
    assert.ok(Math.hypot(b.x - a.x, b.y - a.y) <= 0.006)
  }
  assert.equal(device(driver, layout, lap(4)).translation.at, undefined)
  assert.equal(device(driver, layout).translation.at, undefined)
  assert.equal(
    device({ ...driver, x: 1 }, layout, lap(3)).translation.at,
    undefined,
  )
  assert.equal(
    sessionTranslation(samples.slice(0, 4 * 584), layout, lap(3))?.at,
    undefined,
  )
  const gap = samples.filter((p) => p.t < start + 5000 || p.t > start + 6000)
  assert.equal(sessionTranslation(gap, layout, lap(3))?.at, undefined)
})
test('超级马力主线、路肩及发车直道与航拍标注一致', () => {
  const layout = catalog.find((l) => l.track === supermali)!
  assert.ok(layout.length > 930 && layout.length < 938)
  assert.throws(() => readScene(JSON.stringify({ ...demo, id: supermali.id })))
  const road = supermali.sections
  const index = (s: number) => Math.round((s * road.length) / layout.length)
  const widths = road.map((p) => p.left + p.right)
  assert.ok(Math.abs(widths[0] - 9.2) < 0.1)
  assert.ok(widths[index(863)] > 11.5)
  // 红白板和黄色铺装分开。外侧板在出弯处收窄，中央黄区之后留白。
  assert.ok(maliKerb(index(436), 1) > 1.15)
  assert.ok(Math.abs(maliKerb(index(462), 1) - 0.72) < 0.01)
  assert.equal(maliKerb(index(204), -1), 0)
  assert.ok(maliKerb(index(212), -1) > 1)
  assert.ok(maliKerb(index(217), -1) > 1.5)
  assert.ok(Math.abs(maliKerb.inset(index(217), -1) - 0.31) < 0.01)
  assert.equal(maliKerb.inset(index(194), 1), 0)
  assert.ok(maliKerb(index(703), 1) > 1.8)
  assert.ok(maliKerb(index(692), 1) < 0.6)
  assert.ok(maliKerb(index(504), 1) > 1.2)
  assert.equal(maliKerb(index(528), 1), 0)
  assert.equal(maliKerb(index(763), 1), 0)
  assert.ok(road[1].y < road[0].y)
  for (const [s, side] of [
    [60, 1],
    [195, 1],
    [220, -1],
    [410, -1],
    [495, -1],
    [610, 1],
    [700, 1],
    [825, -1],
    [863, 1],
  ]) {
    assert.ok(maliKerb(index(s), side) > 0.6)
    assert.equal(maliKerb(index(s), -side), 0)
  }
  // 沿程正向检查两侧外沿，紧弯处不允许三角面反折。
  for (const side of [1, -1]) {
    const outer = road.map((p, i) => {
      const a = road[(i + road.length - 1) % road.length],
        b = road[(i + 1) % road.length]
      const dx = b.x - a.x,
        dy = b.y - a.y
      const w =
        (side * ((side > 0 ? p.left : p.right) + maliKerb(i, side) - 0.06)) /
        Math.hypot(dx, dy)
      return { x: p.x + dy * w, y: p.y - dx * w }
    })
    road.forEach((a, i) => {
      const j = (i + 1) % road.length,
        b = road[j]
      assert.ok(
        (outer[j].x - outer[i].x) * (b.x - a.x) +
          (outer[j].y - outer[i].y) * (b.y - a.y) >
          0,
        '路肩反折 ' + i,
      )
    })
  }
})
test('超级马力回头弯两侧沥青边缘无局部尖折', () => {
  const road = supermali.sections
  const n = road.length
  for (const side of [1, -1]) {
    const edge = road.map((p, i) => {
      const a = road[(i + n - 1) % n]
      const b = road[(i + 1) % n]
      const dx = b.x - a.x,
        dy = b.y - a.y
      const d = (side > 0 ? p.left : -p.right) / Math.hypot(dx, dy)
      return { x: p.x + dy * d, y: p.y - dx * d }
    })
    // 用前后各约 1.6 米的断面求三点外接圆曲率，避免将细小的网格误差放大。
    for (const [i, p] of edge.entries()) {
      const a = edge[(i + n - 4) % n],
        b = edge[(i + 4) % n]
      const ax = a.x - p.x,
        ay = a.y - p.y
      const bx = b.x - p.x,
        by = b.y - p.y
      const curvature =
        (2 * Math.abs(ax * by - ay * bx)) /
        (Math.hypot(ax, ay) * Math.hypot(bx, by) * Math.hypot(bx - ax, by - ay))
      assert.ok(curvature < 0.44, '边线曲率异常 ' + i)
    }
  }
})
test('超级马力直道两侧边线保持笔直，路肩不挤占路宽', () => {
  const { length } = catalog.find((l) => l.track === supermali)!
  const road = supermali.sections
  const index = (s: number) => Math.round((s * road.length) / length)
  for (const [start, end] of [
    [83, 112],
    [161, 171],
    [298, 307],
    [346, 395],
    [729, 748],
    [786, 842],
    [895, length + 39],
  ]) {
    const at = (i: number) => road[i % road.length]
    const first = at(index(start))
    const last = at(index(end))
    const dx = last.x - first.x
    const dy = last.y - first.y
    for (let i = index(start); i <= index(end); i++) {
      const p = at(i)
      const shift =
        ((p.x - first.x) * dy - (p.y - first.y) * dx) / Math.hypot(dx, dy)
      assert.ok(Math.abs(shift + p.left - first.left) < 0.01, '左边线 ' + i)
      assert.ok(Math.abs(shift - p.right + first.right) < 0.01, '右边线 ' + i)
    }
  }
})
test('超级马力长时间等候后识别计时圈，片段不冒充完整布局', () => {
  const { lat, lng } = supermali.frame.origin
  const run = supermali.sections
    .filter((_, i) => i % 4 === 0)
    .map((p, i) => ({
      ...sample(lng + p.x / 91500, lat - p.y / 110940, 60000 + i * 100),
      lapNum: 1,
      speed: 57,
    }))
  const wait = Array.from({ length: 500 }, (_, i) => ({
    ...sample(lng + 0.001, lat, i * 100),
    lapNum: 0,
  }))
  assert.equal(identify([...wait, ...run])?.track, supermali)
  assert.equal(identify([...wait, ...run.slice(0, 120)]), undefined)
  assert.equal(
    identify(
      run
        .slice()
        .reverse()
        .map((s, i) => ({ ...s, t: i * 100 })),
    ),
    undefined,
  )
  assert.equal(sessionTranslation(run, compileTrack(supermali)), undefined)
})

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
test('对比曲线保留正负秒差与零线，局部速度轴自动适配', () => {
  assert.equal(scaleLimits([.003, 5.461], true).min, 0)
  assert.equal(scaleLimits([-.004, -1.205], true).max, 0)
  for (const values of [[], [0], [-.02, .2]]) {
    const { min, max } = scaleLimits(values, true)
    assert(min < 0 && max > 0 && Number.isFinite(max - min))
  }
  const speed = scaleLimits([28, 60], false)
  assert(speed.min > 0 && speed.min <= 28 && speed.max >= 60)
  assert.equal(signed(-.0001, 3), '0.000')
  assert.equal(signed(.127, 3), '+0.127')
})

test('放大分段保留插值端点，视频用实跑里程，三维用赛道里程或时间', () => {
  const { analysis, rows } = videoSectors([aRuns[0].item, bRuns[0].item], aDriver.samples, [custom])
  const distances = plotSections(analysis, rows, 'distance')
  const times = plotSections(analysis, rows, 'timeA', true)
  const track = plotSections(analysis, rows, 'distance', true)
  rows.forEach((row, i) => {
    assert.equal(times[i].from, row.start)
    assert.equal(track[i].to, row.s.end)
    assert.equal(distances[i].from, analysisAt(analysis, row.start, 'timeA')!.distance)
  })
  for (const key of ['distance', 'timeA'] as const) {
    const end = analysis.points[analysis.points.length - 1][key]
    const [from, to] = plotRange(end, end / 4, end)
    assert(Math.abs(to - end) < 1e-6)
    const points = plotWindow(analysis, key, from, to)
    assert.deepEqual(points[0], analysisAt(analysis, from, key))
    assert.deepEqual(points[points.length - 1], analysisAt(analysis, to, key))
    assert.deepEqual(plotRange(0, 2 * end, end), [0, end])
    assert.deepEqual(plotRange(0, 0, end), [0, end / 64])
  }
})

test('双圈视频与三维共用弯道边界，各段秒差之和等于整圈差，点击入口同步 A 和 B', () => {
  const a = aRuns[0], b = bRuns[0]
  const { analysis, rows, source } = videoSectors([a.item, b.item], aDriver.samples, [custom])
  assert.equal(source, custom.track.name)
  assert.ok(rows.length > 1)
  const expected = review(sectors(custom, a.axis.origin), [a, b], [a, b])
  assert.deepEqual(rows.map(r => r.delta), expected.rows.map(r => r.delta))
  assert.ok(Math.abs(rows.reduce((sum, r) => sum + r.delta, 0) - (b.axis.duration - a.axis.duration)) < 1e-6)
  for (const row of rows) {
    const point = analysisAt(analysis, row.start, 'timeA')!
    assert.ok(Math.abs(point.timeB - b.axis.timeAt(row.s.start)) < 1e-6)
  }
})
test('视频分段未匹配场地时标注估算，GPS 中断时不推测分段', () => {
  const a = aRuns[0].item, b = bRuns[0].item
  const { rows, source } = videoSectors([a, b], aDriver.samples, [])
  assert.equal(source, 'GPS 估算')
  assert.ok(rows.length > 1)
  assert.ok(Math.abs(rows.reduce((sum, r) => sum + r.delta, 0) - (b.lap.lapTime - a.lap.lapTime)) < 1e-6)
  const gap = { ...b, samples: b.samples.filter((_, i) => i < 15 || i > 30) }
  assert.equal(videoSectors([a, gap], aDriver.samples, []).rows.length, 0)
})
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
test('双车读数按各自里程切段，过线保留末段，极速只统计所选圈', () => {
  const sections = sectors(custom, 0)
  const { rows } = review(sections, [aRuns[0], bRuns[0]], [...aRuns, ...bRuns])
  assert.equal(sectorAt(rows, 0), rows[0])
  assert.equal(sectorAt(rows, sections[0].end), rows[1])
  assert.equal(sectorAt(rows, custom.length), rows.at(-1))
  const r = aRuns[0]
  const samples = [30, 65.5, NaN, 43].map(speed => ({...r.item.samples[0], speed}))
  assert.equal(lapPeak({...r, item: {...r.item, samples}}), 65.5)
})
const grid = (...all: Run[][]) => all.map((runs) => ({ runs, first: 0 }))
test('连续比赛使用场次轨迹，不把单圈平移带到下一次过线', () => {
  const first = { ...aRuns[0], racePath: aRuns[0].path, path: bRuns[0].path }
  const r = race(grid([first], bRuns))
  assert.ok(r.duration)
  assert.equal(r.state(0)[0].run.path, aRuns[0].path)
  assert.equal(first.path, bRuns[0].path)
})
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

test('全景与俯视在横竖屏完整容纳三个场地，赤鸢切换布局不跳变', () => {
  const bounds = catalog.map(({ track }) => overviewBounds(track))
  for (const box of bounds.slice(2, 5)) assert.deepEqual(box, bounds[1])
  for (const box of bounds) {
    for (const [w, h] of [[366, 464], [1040, 810], [1256, 570], [1920, 910]]) {
      for (const top of [true, false]) {
        const pose = overviewPose(box, w / h, 36, top, h)
        for (const z of [box.far, box.near]) {
          const dz = z - pose.z
          const half = (pose.distance - dz * pose.cos) * Math.tan(Math.PI / 10)
          assert(half > 0 && (box.right - pose.x) <= half * w / h * 0.921)
          const y = (1 + dz * pose.sin / half) * h / 2
          assert(y >= 53 && y <= h - 37)
        }
      }
    }
  }
})

import venues from '../src/tracks/mycarting.json'
import { readFileSync } from 'node:fs'
test('共享模型路径闭合、资源有效且不直接注册为固定标定', () => {
  assert.equal(new Set(venues.map(v => v.id)).size, 5)
  for (const {id, length, route} of venues) {
    assert(!catalog.some(l => l.track.id === id))
    const glb = readFileSync('public/mycarting/' + id + '.glb')
    assert.equal(glb.toString('ascii', 0, 4), 'glTF')
    assert.equal(glb.readUInt32LE(8), glb.length)
    let total = 0
    for (const [i, [x, h, z, left, right]] of route.entries()) {
      assert(left > 2 && right > 2 && left + right < 30, id)
      const [a, y, b] = route[(i + 1) % route.length]
      const step = Math.hypot(x - a, z - b)
      assert(step > 0 && step < 3 && Math.abs(h - y) < 1, id)
      total += step
    }
    assert(Math.abs(total - length) < 4, id)
  }
})

test('温州梦工厂主线从棋盘线向左闭合，投影保持米制距离', () => {
  const layout = catalog.find(l => l.track.id === 'wenzhou')!
  const { sections, frame } = layout.track
  for (const origin of [0, 7, -8, 230]) {
    const parts = sectors(layout, origin)
    assert.equal(new Set(parts.filter(s => s.name.startsWith('T')).map(s => s.name)).size, 16)
    assert(Math.abs(parts.reduce((sum,s) => sum + s.end - s.start, 0) - layout.length) < 1e-6)
    assert(parts.every((s,i) => !i || Math.abs(parts[i-1].end - s.start) < 1e-6))
  }
  assert(layout.length > 790 && layout.length < 805)
  assert(sections[1].x < sections[0].x)
  const p = frame.project(frame.origin)
  const fix = { ...frame.origin, lng: frame.origin.lng + 0.0001 }
  const q = frame.project(fix)
  assert(Math.abs(Math.hypot(q.x - p.x, q.y - p.y) - localFrame(frame.origin).project(fix).x) < 1e-6)
  for (const [i, a] of sections.entries()) {
    const b = sections[(i + 1) % sections.length]
    assert(a.left > 3 && a.right > 3)
    assert(Math.abs(Math.hypot(a.x - b.x, a.y - b.y) - layout.length / sections.length) < 0.03)
  }
})

test('温州紧弯沥青和路肩外沿不折返，T12 与 T13 之间保留草带', () => {
  const road = catalog.find(l => l.track.id === 'wenzhou')!.track.sections
  const n = road.length
  const dirs = road.map((_, i) => {
    const a = road[(i + n - 1) % n], b = road[(i + 1) % n]
    const len = Math.hypot(b.x - a.x, b.y - a.y)
    return { x: (b.x - a.x) / len, y: (b.y - a.y) / len }
  })
  for (const side of [-1, 1]) {
    for (const kerb of [false, true]) {
      const edge = road.map((p, i) => {
        // buildKerbs 的板内沿与路面搭接 6 cm。
        const extra = kerb ? Math.max(0, kerbWidth(i, side) - 0.06) : 0
        const d = side * ((side > 0 ? p.left : p.right) + extra)
        return { x: p.x + dirs[i].y * d, y: p.y - dirs[i].x * d }
      })
      edge.forEach((a, i) => {
        const j = (i + 1) % n, b = edge[j]
        for (const t of [dirs[i], dirs[j]])
          assert((b.x - a.x) * t.x + (b.y - a.y) * t.y > 0, `断面 ${i} 侧 ${side}`)
      })
    }
  }
  assert.equal(kerbWidth(1349, -1), 0)
  assert(kerbWidth(1188, -1) > 1)
  assert(kerbWidth(1400, -1) > 1.8)
  assert(kerbWidth(1461, 1) > 1.8)
})

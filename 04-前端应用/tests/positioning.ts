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

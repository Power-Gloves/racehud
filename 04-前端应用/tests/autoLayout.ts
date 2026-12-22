import assert from 'node:assert/strict'
import type { Sample } from '../src/types'
import { localFrame } from '../src/tracks/coordinates'
import { autoLayout, closedLoop } from '../src/tracks/autoLayout'
import { gpsPair } from '../src/tracks/gpsPair'
import { driverLaps, gpsOnly, validRuns, zero } from '../src/tracks/sessions'
import models from '../src/tracks/mycarting.json'

// 不依赖用户文件。旋转、平移并移动计时线，在任意经纬度生成模拟记录。
function session(route: number[][], sign = 1, start = 47, shift = 0) {
  const frame = localFrame({ lat: 30, lng: 110 })
  const { x: east, y: south } = frame.project({ lat: 31, lng: 111 })
  const c = Math.cos(.47), s = Math.sin(.47), n = route.length
  let distance = 0
  const samples: Sample[] = []
  for (let i = 0; i <= n * 4; i++) {
    const j = (start + sign * (i % n) + n) % n
    const [x, altitude, y] = route[j]
    const [a, , b] = route[(j - sign + n) % n]
    if (i) distance += Math.hypot(x - a, y - b)
    samples.push({
      t: 10000 + i * 150, lapNum: 1 + Math.floor(i / n), lapTimeInLap: i % n * 150,
      lat: 30 + (s * x + c * y) / south, lng: 110 + (c * x - s * y + shift) / east,
      speed: 60, altitude, heading: 0, sats: 12, acceleration: 0, gLong: 0, gLat: 0, distance,
    })
  }
  return { ...zero, id: 'test', name: 'test', duration: 0, samples }
}

async function check() {
  for (const { route, id } of models) {
    for (const sign of [1, -1]) {
      const a = session(route, sign)
      const items = gpsOnly(a.samples, [])
      const pending = autoLayout(a.samples, items)
      assert.equal(autoLayout(a.samples, items), pending)
      const layout = await pending
      assert(layout, id)
      assert.equal(layout.track.id, id)
      assert.equal(layout.track.direction, sign === 1 ? 'forward' : 'reverse')
      const start = layout.track.frame.project(a.samples[0])
      const gate = layout.track.sections[0]
      assert(Math.hypot(start.x - gate.x, start.y - gate.y) < .5, id)
      const runs = validRuns(items, layout, '柔顺', a)
      assert.equal(runs.length, 4, id)
      if (id !== 'tianjin') continue
      const ref = runs[0].axis
      const count = (b: typeof a) =>
        validRuns(driverLaps(b, layout, ref.origin), layout, '柔顺', b, ref).length
      assert(count(session(route, sign, 62)) >= 2)
      assert.equal(count(session(route, -sign)), 0)
      assert.equal(count(session(route, sign, 47, 500)), 0)
      assert(gpsPair(items, gpsOnly(session(route, sign).samples, [])))
      assert(!gpsPair(items, gpsOnly(session(route, -sign).samples, [])))
      assert(!gpsPair(items, gpsOnly(session(route, sign, 47, 500).samples, [])))
      const item = items[0]
      assert(!closedLoop({ ...item, samples: item.samples.filter((_, i) => i < 4 || i > 40) }))
      assert(!closedLoop({ ...item, samples: [{ ...item.samples[0], lat: NaN }, ...item.samples.slice(1)] }))
    }
    console.log('通过 自动标定正反向与完整圈校验', id)
  }
  const oval = session(Array.from({ length: 400 }, (_, i) =>
    [200 * Math.cos(i * Math.PI / 200), 0, 100 * Math.sin(i * Math.PI / 200)]))
  const items = gpsOnly(oval.samples, [])
  assert.equal(await autoLayout(oval.samples, items), undefined)
  assert(gpsPair(items))
  assert(!gpsPair(items.slice(0, 1)))
  console.log('通过 未收录的赛道仅提供同向完整圈的二维对比')
}

check().catch(e => { console.error(e); process.exitCode = 1 })

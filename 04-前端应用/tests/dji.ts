import assert from 'node:assert/strict'
import { RemoteGps } from '../src/telemetry/djiGps'
import { parsePb } from '../src/telemetry/protobuf'
import { embeddedGps } from '../src/telemetry/media'

// Action 4 外设消息，模拟仅向东行驶，北向零分量被省略。
function frame(lat: number, valid = 1) {
  const buf = Buffer.from('2223121a0a140801110000000000000000190000000000000000200128011a051500002041','hex')
  buf.writeDoubleLE(lat, 9)
  buf.writeDoubleLE(113, 18)
  buf[27] = valid
  return parsePb(buf, 0, buf.length)
}
const gps = new RemoteGps()
gps.add([], 1000000)
gps.add(frame(NaN), 1100000)
gps.add(frame(34, 0), 1200000)
assert.equal(gps.finish(), undefined)
gps.add(frame(34), 1300000)
gps.add(frame(34), 1316667)
assert.equal(gps.finish(), undefined)
gps.add(frame(34.00001), 1400000)
const samples = gps.finish()!
assert.deepEqual(samples.map(s => s.t), [300, 400])
assert.equal(samples[0].speed, 36)
assert.equal(samples[0].heading, 90)
const data = embeddedGps({ device: 'dji', model: 'Action 4', samples, hasGps: true,
  sampleCount: 2, durationSec: .4, accel: { t: [], mag: [], source: 'dji', rate: 60 } })
assert.equal(data?.meta.videoOrigin, 0)
assert.equal(data?.meta.relativeTime, true)
assert.equal(data?.meta.sampleRate, 10)
console.log('通过：DJI 遥控器延迟定位、无效点、重复点、缺省速度分量和视频零点')

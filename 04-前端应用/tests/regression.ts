import { pickerAccept } from '../src/components/pickerAccept'
import { movieMargins } from '../src/mailang/movieRange'
import { movieCamera, movieState } from '../src/mailang/movieCamera'
import type { Run } from '../src/tracks/sessions'
import { Vector3 } from 'three'
import { smartShot } from '../src/mailang/smartShot'
import assert from 'node:assert/strict'
import { packGps, unpackGps, savedLag } from '../src/telemetry/racehudGps'
import { embeddedGps, isGpsPair, selectMedia } from '../src/telemetry/media'
import { interpolateSampleAt } from '../src/telemetry/laps'
import { autoDetectLaps, detectGate } from '../src/telemetry/autoLap'
import { gatePath } from '../src/telemetry/gatePath'
import { alignAccel } from '../src/telemetry/align'
import { gpsToVideo, videoToGps, validateRange, lapSeekTime, snapOffset } from '../src/telemetry/time'
import { nearestCrossing, prepareTelemetry, previewGate } from '../src/telemetry/prepare'
import { createStartLightsCue, getStartLightsState } from '../src/themes/startLights'
import { measureLapDistance } from '../src/telemetry/lapDistance'
import { compareTimeAt, getComparableLaps, replayEntry, replayTimeline } from '../src/telemetry/lapCompare'
import { analysisAt, buildLapAnalysis } from '../src/telemetry/lapAnalysis'
import type { ComparableLap } from '../src/telemetry/lapCompare'
import { time, values } from '../src/themes/studio/graphics'
import { inertia } from '../src/themes/inertia'
import { minimalGForce } from '../src/themes/builtin/minimal'
import { steeringAngle } from '../src/themes/steering'
import { previewFrame } from '../src/themes/studio/preview'
import { recentSpeed } from '../src/themes/studio/kerb'
import { speedScale } from '../src/themes/studio/formula'
import { gpsCourse, lapArc } from '../src/themes/studio/gpsCourse'
import { getTheme, THEMES } from '../src/themes'

import { videoLayout } from '../src/themes/layout'
import { parseVbo } from '../src/telemetry/vbo'
import { videoVbo } from '../src/export/vbo'
import { matchesVideoFixes } from '../src/telemetry/vbo'
import { exportPlan } from '../src/export/plan'
import { cornerAt } from '../src/themes/stats'
import { createSession, lapClock } from '../src/telemetry/session'

let failures = 0
function test(name: string, fn: () => void) {
  try { fn(); console.log('通过：' + name) }
  catch (e) { failures++; console.error('失败：' + name, (e as Error).message) }
}
test('智能双车镜头按速度拉远，过线前后不因采样窗口截断而推近', () => {
  const segment = { start: 0, end: 5000, at: (t: number) => new Vector3(0, 0, Math.min(5000, Math.max(0, t)) * 0.018) }
  const fast = smartShot(segment, 2000, 1, 16 / 9)
  const slow = smartShot({ ...segment, at: t => new Vector3(0, 0, t * 0.006) }, 2000, 1, 16 / 9)
  assert(slow.distance >= 17 && fast.distance > slow.distance && fast.lead > slow.lead)
  for (const t of [0, 5000]) assert.deepEqual(smartShot(segment, t, 1, 16 / 9), fast)
})
test('智能镜头预判弯向，车距增大和竖屏时扩大取景范围', () => {
  const segment = { start: 0, end: 5000, at: (t: number) => new Vector3(Math.max(0, t - 2100) / 100, 0, t / 100) }
  const shot = smartShot(segment, 2000, 6, 16 / 9)
  assert(shot.heading.x > 0 && shot.heading.z > 0)
  assert(shot.distance > smartShot(segment, 2000, 1, 16 / 9).distance)
  assert(smartShot(segment, 2000, 6, 9 / 16).distance > shot.distance)
})
test('三维整圈缓冲受两车连续采样限制，过线前后时间轴和正式成绩相互独立', () => {
  const run = (startT: number, duration: number, before: number, after: number) => {
    const endT = startT + duration * 1000
    return {
      axis: { duration, distanceAt: (t: number) => t / duration, timeAt: (s: number) => s * duration },
      item: { lap: { startT, endT } },
      path: () => ({ start: startT - before * 1000, end: endT + after * 1000, at: (t: number) => new Vector3(0, 0, (t-startT)/100) }),
    } as Run
  }
  const pair = [run(10000, 58, 6, 4), run(90000, 60, 3, 5)]
  assert.deepEqual(movieMargins(pair, false), { before: 3, after: 2 })
  assert.deepEqual(movieMargins(pair, true), { before: 3, after: 4 })
  assert.deepEqual(movieMargins([pair[0], run(0, 60, 0, 0)], false), { before: 0, after: 0 })
  assert.deepEqual(movieState(pair, false, -3).stamps, [7000, 87000])
  assert.deepEqual(movieState(pair, false, 59).stamps, [69000, 149000])
  assert.deepEqual(movieState(pair, false, 62).stamps, [72000, 152000])
  const post = movieState(pair, true, 59)
  assert.deepEqual(post.stamps, [69000, 151000])
  assert.equal(post.delta, 2)
  assert.equal(post.clock, 58)
  const pose = movieCamera(pair, false, 9 / 16, '绕车环拍', -3, 62)
  for (const t of [0, 58, 60]) assert(pose(t)!.aim.distanceTo(pose(t - 1/60)!.aim) < 0.25)
})
test('三维导出按圈时间连续取景，跨五秒边界和回拖不跳机位', () => {
  const run = (x: number) => ({
    axis: { duration: 15, distanceAt: (t: number) => t * 10, timeAt: (s: number) => s / 10 },
    item: { lap: { startT: 0, endT: 15000 } },
    path: () => ({ start: 0, end: 15000, at: (t: number) => new Vector3(x, 0, t * 0.01) }),
  } as Run)
  for (const style of ['智能跟车', '自动运镜', '无人机跟拍', '绕车环拍']) {
    const pose = movieCamera([run(0), run(2)], false, 9 / 16, style)
    const mid = pose(5)!
    assert(mid.eye.distanceTo(pose(5 - 1 / 60)!.eye) < 0.4)
    assert(mid.eye.distanceTo(pose(5 + 1 / 60)!.eye) < 0.4)
    assert(Math.abs(mid.aim.x - 1) < 1e-6)
    assert.deepEqual(pose(5), mid)
    const offset = (t: number) => {
      const shot = pose(t)!
      return shot.eye.sub(shot.aim).setY(0).normalize()
    }
    if (style === '绕车环拍') {
      assert(offset(0).dot(offset(7)) < -0.999)
      assert(offset(0).dot(offset(14)) > 0.999)
    }
    if (style === '无人机跟拍') assert(pose(0)!.eye.y > pose(8)!.eye.y)
  }
})
function sample(t: number, lapNum = 1, lapTimeInLap = t) {
  return { t, lapNum, lapTimeInLap, lat: 30, lng: 114, speed: 30, heading: 0, altitude: 0, sats: 10, acceleration: 0, gLong: 0, gLat: 0, distance: 0 }
}
test('关键帧按屏幕像素吸附，移动任一轨道后视频与 GPS 的时间换算一致', () => {
  const origin = 1760000000000
  for (const [gps, video] of [[18000, 15000], [0, 133.5], [4520.25, 0]]) {
    const dataOffset = origin - 700
    const videoOffset = origin + 300
    const nearData = videoOffset + video - gps + 80
    const nearVideo = dataOffset + gps - video - 80
    const movedData = snapOffset(nearData, gps, videoOffset + video, .1)
    const movedVideo = snapOffset(nearVideo, video, dataOffset + gps, .1)
    assert.equal(videoToGps(video / 1000, origin, movedData, videoOffset), origin + gps)
    assert.equal(gpsToVideo(origin + gps, origin, dataOffset, movedVideo), video / 1000)
    assert.equal(snapOffset(nearData, gps, videoOffset + video, .2), nearData)
    assert.equal(snapOffset(nearVideo, video, null, .1), nearVideo)
  }
  assert.equal(snapOffset(-110, 100, 0, .1), -100)
})
test('手动设线后点第 5 圈，视频回读截断到微秒也不退回第 4 圈', () => {
  const start = 1760000000000
  const crossing = start + 262583.00927734375
  for (const [dataOffset, videoOffset] of [[0, 0], [540, -310.225]]) {
    const target = lapSeekTime(crossing, start, dataOffset, true)
    const readback = Math.floor((target - videoOffset) * 1000) / 1e6
    const gps = videoToGps(readback, start, dataOffset, videoOffset)
    assert.ok(gps >= crossing && gps <= crossing + 1)
    assert.equal(lapSeekTime(crossing, start, dataOffset, false), crossing - start + dataOffset)
    assert.equal(gpsToVideo(crossing, start, dataOffset, videoOffset), (crossing - start + dataOffset - videoOffset) / 1000)
  }
})

test('圈结束应使用下一圈过线时刻，尾部残圈不能成为最佳圈', () => {
  const samples = [sample(0), sample(59900), sample(60000, 2, 0), sample(108000, 2, 48000)]
  const result = createSession({samples,meta:{...previewFrame.meta,startTime:0}}).at(59950)
  assert.equal(result.laps[0].lapTime, 60)
  assert.equal(result.bestLap?.lapNum, 1)
  assert.equal(result.currentLap?.lapNum, 1)
})
test('10 Hz、90 km/h：移动 0.1 米时检测线应在两点之间，过线时间随之改变 4 ms', () => {
  for (const length of [100, 5000]) {
    const points = Array.from({ length }, (_, i) => ({
      ...sample(i * 100), speed: 90, lat: 30 + i * 2.5 / (6371000 * Math.PI / 180),
    }))
    const map = gatePath(points)
    const pos = map.atDistance(map.distance(20) + .1)
    assert.ok(Math.abs(pos - 20.04) < 1e-6)
    assert.ok(Math.abs(map.atTime(2004) - pos) < 1e-6)
    const gate = autoDetectLaps(points, { trackPosition: pos / map.last })
    assert.equal(gate.crossings.length, 1)
    assert.ok(Math.abs(gate.crossings[0] - 2004) < .001)
    assert.ok(Math.abs(map.nearest(0, -50.1) - pos) < 1e-6)
  }
})
test('手动预览不改设备数据，应用后圈边界保留采样间的过线时刻', () => {
  const samples = Array.from({ length: 1201 }, (_, i) => {
    const a = i / 400 * Math.PI * 2
    return { ...sample(i * 100), lat: 30 + Math.sin(a) * .001, lng: 114 + Math.cos(a) * .001 }
  })
  const raw = { samples, meta: { ...previewFrame.meta, startTime: 0, endTime: 120000 } }
  const map = gatePath(samples)
  const pos = map.atTime(2004) / map.last
  const before = JSON.stringify(samples)
  const preview = detectGate(samples, { trackPosition: pos })
  assert.equal(JSON.stringify(samples), before)
  const applied = prepareTelemetry(raw, pos)
  assert.equal(applied.crossings, 3)
  assert.deepEqual(applied.finishLine, preview.finishLine)
  const session = createSession(applied.data)
  const first = session.laps.find(l => l.lapNum === 1)!
  assert.ok(Math.abs(first.startT - 2004) < .001)
  assert.ok(Math.abs(first.endT - 42004) < .001)
  assert.equal(prepareTelemetry(raw, null).data, raw)
})
test('微调起跑线优先跟随当前过线，避开没有视频覆盖的圈次', () => {
  const times = [1000, 61000.25, 121000, 181000]
  assert.equal(nearestCrossing(times, 61010, 0, 190000), 61000.25)
  assert.equal(nearestCrossing(times, 1000, 4000, 190000), 61000.25)
  assert.equal(nearestCrossing(times, 181000, 100000, 180000), 121000)
  assert.equal(nearestCrossing(times, 5000, 2000, 12000), undefined)
  assert.equal(nearestCrossing([], 5000, 0, 50000), undefined)
})
test('起跑线实时圈速与应用结果一致，保留设备圈号并排除首尾残圈', () => {
  const samples = Array.from({ length: 1261 }, (_, i) => {
    const a = i / 400 * Math.PI * 2
    return { ...sample(i * 100, 4 + Math.floor((i + 50) / 400), ((i + 50) % 400) * 100),
      lat: 30 + Math.sin(a) * .001, lng: 114 + Math.cos(a) * .001 }
  })
  const raw = { samples, meta: { ...previewFrame.meta, startTime: 0, endTime: 126000 } }
  const before = JSON.stringify(samples)
  const device = previewGate(raw, null, false)
  assert.deepEqual(device.laps.map(l => l.lapNum), [5, 6])
  const pos = 20.25 / (samples.length - 1)
  const manual = previewGate(raw, pos, false)
  const file = { ...raw, meta: { ...raw.meta, fileLine: manual.finishLine! } }
  for (const useFile of [false, true]) {
    const position = useFile ? null : pos
    const preview = previewGate(file, position, useFile)
    const applied = prepareTelemetry(file, position, useFile)
    const reopened = previewGate(file, position, useFile, applied)
    assert.equal(preview.laps.length, 3)
    assert.equal(preview.times.length, 4)
    assert.equal(preview.laps.filter(l => l.isBest).length, 1)
    for (const [i, lap] of preview.laps.entries()) {
      assert.equal(lap.lapNum, reopened.laps[i].lapNum)
      assert.equal(lapClock(lap.lapTime, 3), lapClock(reopened.laps[i].lapTime, 3))
    }
  }
  assert.equal(previewGate({ ...raw, samples: samples.slice(0, 160) }, pos, false).laps.length, 0)
  assert.equal(JSON.stringify(samples), before)
})
test('高采样率低速轨迹也应检测到完整圈', () => {
  const samples = Array.from({ length: 1201 }, (_, i) => {
    const a = i / 400 * Math.PI * 2
    return { ...sample(i * 50), lat: 30 + Math.sin(a) * 10 / 111195, lng: 114 + Math.cos(a) * 10 / (111195 * Math.cos(Math.PI / 6)), speed: 11.3 }
  })
  assert.ok(autoDetectLaps(samples).lapCount >= 2)
})
test('不足最小重叠的自动对齐应拒绝而非返回成功', () => {
  const sig = { t: [0, 1], mag: [0, 1], rate: 1, source: 'dlap' as const }
  assert.throws(() => alignAccel(sig, sig), /重叠|不足/)
})
test('航向跨北方时使用最短角度插值', () => {
  assert.equal(interpolateSampleAt([{ ...sample(0), heading: 359 }, { ...sample(100), heading: 1 }], 50)?.heading, 0)
})
test('正负偏移均能往返换算，导出与预览一致', () => {
  for (const offset of [-5000, 0, 7000]) {
    const gps = videoToGps(12, 100000, 50000, 50000 + offset)
    assert.equal(gps, 112000 + offset)
    assert.equal(gpsToVideo(gps, 100000, 50000, 50000 + offset), 12)
  }
  assert.deepEqual(validateRange(-2, 12, 10), { startSec: 0, endSec: 10 })
  for (const range of [[12, 13], [4, 2], [NaN, 3]]) assert.throws(() => validateRange(range[0], range[1], 10))
})
test('DLAP 默认及重置恢复原始圈号，重分圈不能污染源数据', () => {
  const samples = Array.from({ length: 1201 }, (_, i) => {
    const a = i / 400 * Math.PI * 2
    return { ...sample(i * 50, Math.floor(i / 400) + 1), lat: 30 + Math.sin(a) * .001, lng: 114 + Math.cos(a) * .001 }
  })
  const raw = { samples, meta: { startTime: 0, endTime: 60000, duration: 60000, count: samples.length, sampleRate: 20, source: 'dragy-dlap', model: '测试', columns: [] } }
  const before = JSON.stringify(raw)
  assert.equal(prepareTelemetry(raw, null).data, raw)
  assert.notEqual(prepareTelemetry(raw, .4).data, raw)
  assert.equal(JSON.stringify(raw), before)
  assert.equal(prepareTelemetry(raw, null).data, raw)
})
test('已知偏移的合成信号能恢复方向和数值', () => {
  const wave = (t: number) => Math.sin(t * .7) + .5 * Math.sin(t * 1.73) + .2 * Math.cos(t * .31)
  const make = (shift: number) => ({ t: Array.from({ length: 800 }, (_, i) => i / 10), mag: Array.from({ length: 800 }, (_, i) => wave(i / 10 - shift)), rate: 10, source: 'dlap' as const })
  const result = alignAccel(make(5), make(0), { targetRate: 10, maxLagSec: 10, minOverlapSec: 30 })
  assert.ok(Math.abs(result.lagSeconds - 5) <= .1, String(result.lagSeconds))
})
test('五灯依次点亮，冲线同时熄灭，回拖状态一致', () => {
  const cue = { startT: 10000, leadInMs: 5000 }
  assert.equal(getStartLightsState(4999, cue), null)
  for (let i = 0; i < 5; i++) {
    assert.equal(getStartLightsState(5000 + i * 1000, cue)?.lit, i + 1)
    assert.equal(getStartLightsState(5999 + i * 1000, cue)?.lit, i + 1)
  }
  assert.equal(getStartLightsState(10000, cue)?.lit, 0)
  assert.equal(getStartLightsState(10450, cue), null)
  assert.equal(getStartLightsState(6500, cue)?.lit, 2)
  assert.equal(getStartLightsState(7000), null)
})
test('冲线提示受单圈、开关、缓冲及实际视频范围约束', () => {
  const options = { enabled: true, mode: 'lap' as const, lap: { lapNum: 1, startT: 110000, endT: 120000, lapTime: 10, isBest: false, isCurrent: false }, bufferBefore: 5, dataStartT: 100000, dataOffsetMs: 50000, videoOffsetMs: 50000, videoDuration: 60 }
  assert.equal(createStartLightsCue(options)?.leadInMs, 5000)
  assert.equal(createStartLightsCue({ ...options, bufferBefore: 30 })?.leadInMs, 5000)
  const short = createStartLightsCue({ ...options, bufferBefore: 2 })
  assert.equal(short?.leadInMs, 2000)
  assert.equal(getStartLightsState(109600, short)?.lit, 5)
  assert.equal(createStartLightsCue({ ...options, videoOffsetMs: 58000 })?.leadInMs, 2000)
  assert.equal(createStartLightsCue({ ...options, bufferBefore: 0 }), undefined)
  assert.equal(createStartLightsCue({ ...options, enabled: false }), undefined)
  assert.equal(createStartLightsCue({ ...options, mode: 'full' }), undefined)
  assert.equal(createStartLightsCue({ ...options, mode: 'custom' }), undefined)
  assert.equal(createStartLightsCue({ ...options, lap: undefined }), undefined)
  assert.equal(createStartLightsCue({ ...options, videoOffsetMs: 61000 }), undefined)
  assert.equal(createStartLightsCue({ ...options, videoDuration: 5 }), undefined)
})
test('行车线距离按圈边界插值，累计里程不误当圈长', () => {
  const samples = [0, 1000, 2000, 3000].map((t, i) => ({ ...sample(t), distance: 1000 + i * 10 }))
  assert.deepEqual(measureLapDistance(samples, 500, 2500, 1500), { meters: 20, travelledMeters: 10 })
  assert.deepEqual(measureLapDistance(samples, 500, 2500, 0), { meters: 20, travelledMeters: 0 })
  assert.deepEqual(measureLapDistance(samples, 500, 2500, 3000), { meters: 20, travelledMeters: 20 })
  assert.deepEqual(measureLapDistance(samples, -500, 500), { meters: 5, travelledMeters: 5 })
  assert.equal(measureLapDistance([], 0, 1), null)
  assert.equal(measureLapDistance(samples, 4000, 5000), null)
  assert.equal(measureLapDistance(samples, 500, 500), null)
})

test('双圈对比只收录有完整冲线、GPS 与视频覆盖的圈', () => {
  const samples = [0, 1000, 2000, 3000, 4000, 5000, 6000, 7000].map(t => ({ ...sample(t, Math.floor(t / 2000) + 1, t % 2000), distance: t / 10 }))
  const laps = [
    { lapNum: 1, startT: 0, endT: 2000, lapTime: 2, isBest: false, isCurrent: false },
    { lapNum: 2, startT: 2000, endT: 4000, lapTime: 2, isBest: true, isCurrent: false },
    { lapNum: 3, startT: 4000, endT: 6000, lapTime: 2, isBest: false, isCurrent: false },
    { lapNum: 4, startT: 6000, endT: 7000, lapTime: 1, isBest: false, isCurrent: false },
  ]
  const all = getComparableLaps(samples, laps, 7, 0, 0, 0)
  assert.deepEqual(all.map(l => l.lap.lapNum), [1, 2, 3])
  assert.equal(all[0].samples[0].t, 0)
  assert.equal(all[0].samples.at(-1)?.t, 2000)
  assert.equal(compareTimeAt(all[1], 1.25), 3.25)
  assert.equal(compareTimeAt(all[1], 5), 4)
  const shifted = getComparableLaps(samples, laps, 60, 0, 0, -50020)
  assert.equal(replayEntry(shifted, 50), undefined)
  assert.equal(replayEntry(shifted, 52.02)?.item.lap.lapNum, 2)
  assert.equal(replayEntry(shifted, 55.27)?.elapsed, 1.25)
  assert.equal(replayEntry(shifted, 56.02), undefined)
  assert.deepEqual(getComparableLaps(samples, laps, 7, 0, 0, 2500).map(l => l.lap.lapNum), [3])
})

function analysisLap(duration: number, shift = 0): ComparableLap {
  const samples = Array.from({ length: 101 }, (_, i) => ({
    ...sample(i * duration * 10), lat: 30 + Math.sin(i / 100 * Math.PI * 2) * .001,
    lng: 114 + Math.cos(i / 100 * Math.PI * 2) * .001 + shift,
    distance: i * 10, speed: 3600 / duration,
  }))
  return { samples, lap: { lapNum: 1, startT: 0, endT: duration * 1000, lapTime: duration, isBest: false, isCurrent: false }, videoStartSec: 0, videoEndSec: duration }
}

test('全部圈连播按可用圈累计，跨线进入下一圈，末尾停在最后一帧', () => {
  const next = { ...analysisLap(61.3), videoStartSec: 75, videoEndSec: 136.3 }
  const timeline = replayTimeline([analysisLap(58.47), next])
  assert.equal(replayTimeline([]).at(0), undefined)
  assert.deepEqual(timeline.at(-1), { index: 0, elapsed: 0 })
  assert.deepEqual(timeline.at(58.47), { index: 1, elapsed: 0 })
  assert.equal(compareTimeAt(next, timeline.at(59.47)!.elapsed), 76)
  assert.deepEqual(timeline.at(200), { index: 1, elapsed: 61.3 })
})

test('同位置秒差从零开始，慢圈为正，终点等于真实圈时差', () => {
  const result = buildLapAnalysis(analysisLap(60), analysisLap(66))
  assert.equal(result.alignment, 'position')
  assert.equal(result.points[0].delta, 0)
  assert.ok(Math.abs(analysisAt(result, 500)!.delta - 3) < .03)
  assert.equal(result.points[result.points.length - 1].delta, 6)
  assert.ok(result.points.every((p, i) => i === 0 || p.timeB >= result.points[i - 1].timeB))
  assert.ok(Math.abs(analysisAt(result, 30, 'timeA')!.distance - 500) < .01)
})

test('相同圈零秒差，交换参考圈反转终点符号', () => {
  const a = analysisLap(60)
  assert.ok(buildLapAnalysis(a, a).points.every(p => Math.abs(p.delta) < .001))
  const result = buildLapAnalysis(analysisLap(66), a)
  assert.equal(result.points[result.points.length - 1].delta, -6)
})

test('不同轨迹和非法距离不得伪装成可靠位置对齐', () => {
  assert.equal(buildLapAnalysis({ ...analysisLap(60), samples: [] }, analysisLap(60)).alignment, 'invalid')
  assert.equal(buildLapAnalysis(analysisLap(60), analysisLap(66, .01)).alignment, 'progress')
  const broken = analysisLap(60)
  broken.samples[30].distance = -10
  assert.equal(buildLapAnalysis(broken, analysisLap(60)).alignment, 'invalid')
  const plateau = analysisLap(66)
  plateau.samples[30].distance = plateau.samples[29].distance
  assert.ok(buildLapAnalysis(analysisLap(60), plateau).points.every(p => Number.isFinite(p.delta)))
})

test('局部得失时间来自位置用时，而不是整圈时间差线性摊分', () => {
  const a = analysisLap(60), b = analysisLap(60)
  b.samples = b.samples.map((s, i) => ({ ...s, t: s.t + Math.sin(i / 100 * Math.PI * 2) * 2000 }))
  const result = buildLapAnalysis(a, b)
  assert.ok(Math.abs(analysisAt(result, 250)!.delta - 2) < .05)
  assert.ok(Math.abs(analysisAt(result, 750)!.delta + 2) < .05)
  assert.equal(result.points.at(-1)!.delta, 0)
})
test('极简 G 球抑制高频跳动，保持持续过弯、制动和回拖读数', () => {
  const samples = Array.from({length: 21}, (_, i) => ({
    ...sample(i * 100), gLat: i < 10 ? (i % 2 ? 1.3 : .7) : -1, gLong: -.5,
  }))
  const read = (playheadT: number) => minimalGForce({
    ...previewFrame, samples, playheadT, meta: {...previewFrame.meta, sampleRate: 10},
    current: interpolateSampleAt(samples, playheadT),
  })
  const turn = read(400)
  assert.equal(turn.maxG, 2)
  assert.ok(Math.abs(turn.gLat - 1) < .03)
  assert.ok(Math.abs(turn.gLat - read(500).gLat) < .06)
  assert.ok(Math.abs(read(1500).gLat + 1) < 1e-6)
  assert.equal(read(1500).gLong, -.5)
  assert.deepEqual(read(400), turn)
  assert.equal(samples[4].gLat, .7)
})
test('极简 G 球兼容稀疏插值和高负载，缺失读数时居中', () => {
  const samples = [{...sample(0), gLong: 3}, sample(1000)]
  const frame = {...previewFrame, samples, playheadT: 250, current: interpolateSampleAt(samples, 250)}
  assert.deepEqual(minimalGForce(frame), {gLat: 0, gLong: 2.25, maxG: 3})
  assert.deepEqual(minimalGForce({...frame, current: null}), {gLat: 0, gLong: 0, maxG: 3})
})
test('G 球向弯外偏移，加速向下、制动向上。转角跟随转弯方向', () => {
  assert.deepEqual(inertia(-1, .3), { x: 1, y: .3 })
  assert.deepEqual(inertia(.8, -.4), { x: -.8, y: -.4 })
  const angle = (gLat: number, speed = 36) => {
    const samples = [0, 100, 200].map(t => ({...sample(t), gLat, speed}))
    return steeringAngle({...previewFrame, current: samples[1], samples, playheadT: 100})
  }
  const left = angle(-1)!
  assert.ok(left < -30 && left > -40)
  assert.equal(angle(1), -left)
  assert.equal(angle(0), 0)
  assert.equal(angle(1, 3), 0)
  assert.equal(angle(NaN), null)
  assert.ok(angle(1, 10)! < 115)
})
test('转角按采样时间平滑，跳转后可复现，缺航向和断点不画假读数', () => {
  const samples = [0, 100, 200, 300, 400, 1200].map(t => ({...sample(t), gLat: t === 200 ? -1 : 1}))
  const frame = {...previewFrame, current: samples[2], samples, playheadT: 200}
  const before = steeringAngle(frame)
  assert.ok(before != null && before > 0)
  assert.equal(steeringAngle({...frame, playheadT: 900}), null)
  assert.equal(steeringAngle({...frame, current: null}), null)
  assert.equal(steeringAngle({...frame, meta: {...frame.meta, columns: ['velocity', 'lat', 'long']}}), null)
  assert.equal(steeringAngle({...frame, unit: 'mph'}), before)
})
test('新主题圈时按播放时刻计算，毫秒进位和单位换算准确', () => {
  assert.equal(time(59.9996), '01:00.000')
  assert.equal(time(NaN), '--:--.---')
  const frame = {...previewFrame, current: {...sample(0),speed:100,lapTimeInLap:0},playheadT:12345}
  assert.equal(values(frame).elapsed, '00:12.345')
  assert.equal(values({...frame,unit:'mph'}).speed, '62')
  assert.equal(values({...frame,current:null}).speed, '—')
  assert.equal(values({...frame,current:{...sample(0),speed:Infinity,bestCompare:NaN}}).delta, '—')
  assert.equal(values({...frame,playheadT:100000}).elapsed, '00:59.750')
})
test('蓝黄路肩只统计最近六秒，含当前插值点，回拖时不带入未来峰值', () => {
  const samples = [98, 52, 48, NaN, 47, 40, 41, 65].map((speed, i) => ({
    ...previewFrame.samples[0], t: i * 1000, speed,
  }))
  const at = (t: number, speed: number) => recentSpeed({
    ...previewFrame, samples, playheadT: t, current: { ...samples[0], t, speed },
  })
  assert.equal(at(6000, 41).peak, 98)
  assert.equal(at(6900, 62.6).peak, 62.6)
  const result = at(6300, 48.2)
  assert.equal(result.peak, 52)
  assert.deepEqual(result.points.map(s => s.t), [1000, 2000, 4000, 5000, 6000, 6300])
  assert.deepEqual(at(7000, 65).points.map(s => s.t), [1000, 2000, 4000, 5000, 6000, 7000])
})
test('无三维赛道也能按 GPS 走线定位左右弯，回拖位置一致', () => {
  // 八字闭环包含方向相反的两个弯。
  const track = previewFrame.samples.map((s, i, all) => {
    const a = i * Math.PI * 2 / (all.length - 1)
    return { ...s, lat: 30 + .0003 * Math.sin(2 * a), lng: 114 + .00075 * Math.sin(a) }
  })
  const course = gpsCourse(track)!
  assert.deepEqual(course.parts.filter(p => p.name.startsWith('T')).map(p => p.direction), ['右弯', '左弯'])
  const at = course.at(track[170])!
  assert(at > course.at(track[50])! && at < course.length)
  assert.equal(course.at({ ...track[170], lapNum: 6 }), at)
  assert.equal(course.at({ ...track[170], lat: 40 }), undefined)
})
test('未闭合、数据断档或未分圈的 GPS 轨迹不生成弯号', () => {
  const track = previewFrame.samples
  assert.equal(gpsCourse(track.slice(0, 130)), undefined)
  assert.equal(gpsCourse(track.filter((_, i) => i < 10 || i > 20)), undefined)
  assert.equal(gpsCourse(track.map(s => ({ ...s, lapNum: 0 }))), undefined)
})
test('小地图由实际起跑线开始，跨模型零点继续，过线重置', () => {
  assert.equal(lapArc(780, 780, 900, 0), 0)
  assert.equal(lapArc(780, 779, 900, 50), 0)
  assert.equal(lapArc(780, 850, 900, 4000), 70)
  assert.equal(lapArc(780, 20, 900, 10000), 140)
  assert.equal(lapArc(780, 779, 900, 60000), 899)
})
test('方程式机械表按整场极速选量程，英里和公里的刻度均能覆盖最高读数', () => {
  assert.equal(speedScale(65, 'kph'), 80)
  assert.equal(speedScale(120, 'mph'), 80)
  assert.equal(speedScale(120, undefined), 120)
  for (const top of [80.4, 142, 208, 358]) {
    for (const unit of ['mph', 'kph'] as const) {
      const maximum = speedScale(top, unit)
      assert.equal(maximum % 8, 0)
      assert(maximum >= top * (unit === 'mph' ? .621371 : 1))
    }
  }
})
test('新旧主题 ID 无重复，旧收藏能映射到可用布局', () => {
  const ids = ['minimal','kerb','rossa','papaya','silver','charge','custom','custom-no-lap','slipstream','apex','chrono','air','endurance','heritage','sprint','tide','touring']
  assert.deepEqual(THEMES.map(t => t.id).sort(), ids.sort())
  for (const [id, target] of Object.entries({ neon:'slipstream', f1:'apex', jdm:'endurance', race:'chrono', roadbook:'endurance', azure:'apex', mint:'air', coral:'heritage' })) {
    assert.equal(getTheme(id).id, target)
  }
  assert.equal(getTheme('不存在').id, 'minimal')
})

test('视频导出 VBO 保留 UTC 跨日、经纬度方向和速度，忽略无效定位和同毫秒重复点', () => {
  const start = Date.UTC(2026, 11, 31, 23, 59, 59, 910)
  const point = { ...sample(start), lat: -31.12345678, lng: 114.12345678, heading: 89.12, altitude: 35.125 }
  const meta = { ...previewFrame.meta, model: 'HERO13', relativeTime: false }
  const text = videoVbo({meta, samples: [point, {...point,t:start+0.3}, {...point,lat:0,lng:0,t:start+50}, {...point,t:start+100,lng:-114}]})
  assert.match(text, /UTC Date Started: 31\/12\/2026 23:59/)
  assert.match(text, /235959\.910 -1867\.40740680 -6847\.40740680/)
  const out = parseVbo(text)
  assert.equal(out.samples.length, 2)
  assert.equal(out.meta.endTime, start + 100)
  assert.equal(out.meta.model, 'HERO13')
  assert.equal(out.samples[1].lng, -114)
  assert.equal(out.samples[0].altitude, point.altitude)
  assert.equal(out.samples[0].speed, point.speed)
  assert.equal(out.samples[0].heading, point.heading)
})
test('DJI 视频导出 VBO 保留首点延迟与不均匀间隔，不伪造日期或插入补点', () => {
  const meta = { ...previewFrame.meta, source: 'dji', relativeTime: true }
  const samples = [2450.1, 2530.2, 2650.3].map(t => sample(t))
  const text = videoVbo({ samples, meta })
  assert.ok(!text.includes('UTC Date'))
  const out = parseVbo(text)
  assert.equal(out.meta.relativeTime, true)
  assert.equal(out.meta.sampleRate, 10)
  assert.deepEqual(out.samples.map(s => s.t), [2450, 2530, 2650])
  assert.ok(matchesVideoFixes(samples, out.samples))
  assert.equal(savedLag({ samples, meta: { ...meta, videoOrigin: 0 } }, out.samples), 2.45)
  assert.ok(!matchesVideoFixes(samples, out.samples.slice(1)))
  assert.ok(!matchesVideoFixes(samples, out.samples.map((s, i) => i === 1 ? { ...s, lng: s.lng + .00001 } : s)))
  assert.ok(!matchesVideoFixes(samples, out.samples.map(s => ({ ...s, t: s.t + 1 }))))
  assert.throws(() => videoVbo({samples: samples.slice(0, 1), meta}))
  assert.throws(() => videoVbo({samples: [...samples].reverse(), meta}))
})
test('VBO 跨午夜保持间隔，忽略重复时间，拒绝倒退及越界坐标', () => {
  const header = '[laptiming]\nStart -6840 1800 -6841 1800\n[column names]\ntime lat long velocity\n[data]\n'
  const row = (t: string) => t + ' 1800 -6840 60\n'
  const raw = parseVbo(header + row('235959.900') + row('000000.000') + row('000000.000') + row('000000.100'))
  assert.equal(raw.meta.duration, 200)
  assert.equal(raw.samples.length, 3)
  assert.deepEqual(raw.meta.fileLine?.a, {lat:30, lng:114})
  assert.throws(() => parseVbo(header + row('122000') + row('121959')), /倒退/)
  assert.throws(() => parseVbo(header + row('122000') + '122001 6000 0 0'), /无效/)
})

test('文件线只统计穿过有限线段的同向过线，支持反序端点', () => {
  const points = Array.from({length:1201}, (_,i) => {
    const a = i * Math.PI / 200 - .5
    return {...sample(i*50), lat:30+Math.sin(a)*.001,lng:114+Math.cos(a)*.001}
  })
  const a = {lat:30,lng:114.0009}, b = {lat:30,lng:114.0011}
  for (const fileLine of [{a,b},{a:b,b:a}]) {
    const result = autoDetectLaps(points, { fileLine })
    assert.equal(result.lapCount, 2)
    assert.ok(Math.abs(result.crossings[1]-result.crossings[0]-20000)<.001)
  }
  assert.equal(autoDetectLaps(points, { fileLine:{a:{...a,lat:31},b:{...b,lat:31}} }).lapCount,0)
})

test('HUD 的 GPS 秒差与同位置分析一致，过线归入下一圈，范围外无读数', () => {
  const samples = [60,66,70].flatMap((d,i)=>analysisLap(d).samples.slice(0,-1).map(p=>({
    ...p,t:p.t+[0,60000,126000][i],distance:p.distance+i*1000,lapNum:i+1,lapTimeInLap:p.t
  })))
  const session = createSession({ samples, meta:{...previewFrame.meta,startTime:0,deltaSource:'gps'} })
  assert.equal(session.at(-1).current,null)
  assert.equal(session.at(200000).current,null)
  assert.equal(session.at(59999).currentLap?.lapNum,1)
  assert.equal(session.at(60000).current?.lapTimeInLap,0)
  assert.equal(session.at(60000).currentLap?.lapNum,2)
  assert.ok(Math.abs(session.at(93000).current!.bestCompare! - 3)<.05)
  assert.equal(session.at(130000).current?.bestCompare,undefined)
  assert.equal(session.at(10000).current?.bestCompare,0)
  assert.equal(lapClock(59.9999), '1:00.00')
})

test('禁止只导出缓冲，部分圈标记片段，整片不限 700 秒', () => {
  const laps = [analysisLap(60).lap,{...analysisLap(10).lap,lapNum:2,startT:60000,endT:70000}]
  const s = {exportMode:'lap',resolution:'4k',selectedLap:1,bufferBefore:5,bufferAfter:5,startLights:true,unit:'kph',vehicleType:'car'} as const
  assert.throws(()=>exportPlan(s,laps,10,0,12000,0),/重叠/)
  const partial = exportPlan(s,laps,50,0,0,0)
  assert.equal(partial.partial,true)
  assert.equal(partial.endSec,50)
  const full = exportPlan({...s,exportMode:'full'},laps,2070,0,0,0)
  assert.deepEqual([full.startSec,full.endSec,full.outputWidth,full.outputHeight],[0,2070,3840,2160])
})

test('弯速读数随播放时刻回退，切换素材不沿用缓存', () => {
  const samples = [90,70,55,50,57].map((speed,i)=>({...sample(i*500),speed,gLat:i>0 && i<4?1:0}))
  assert.equal(cornerAt(samples,2100)?.minSpeed,50)
  assert.equal(cornerAt(samples,1000),undefined)
  assert.equal(cornerAt(samples,2100)?.maxSpeed,90)
  assert.equal(cornerAt([sample(0)],3000),undefined)
})
test('4K 不经过低分辨率缩放，竖片旋转后填满横屏', () => {
  const size = (rotation: number, w: number, h: number) => videoLayout(3840, 2160, rotation, w, h)
  assert.equal(size(0,3840,2160).drawW,3840)
  assert.equal(size(0,2160,3840).drawH,2160)
  assert.deepEqual(size(90,2160,3840), {boxWidth:2160,boxHeight:3840,drawW:2160,drawH:3840})
  assert.equal(size(270,3840,2160).drawW,2160)
  assert.equal(size(180,1440,1080).drawW,2880)
})

test('设备秒差不跨圈延续，首个新采样恢复设备值', () => {
  const samples = [
    {...sample(0),bestCompare:.4}, {...sample(9900),bestCompare:.4},
    {...sample(10050,2,50),bestCompare:-.1}, {...sample(15000,2,5000),bestCompare:-.2},
  ]
  const session = createSession({samples,meta:{...previewFrame.meta,deltaSource:'device'}})
  assert.equal(session.at(10000).current?.lapNum,2)
  assert.equal(session.at(10000).current?.bestCompare,undefined)
  assert.equal(session.at(10050).current?.bestCompare,-.1)
  assert.equal(session.at(10050).deltaSource,'Δ 设备数据')
})
import { pixel, isMailang } from '../src/tracks/mailang'
test('麦浪计时点在发车格，向西行驶，排除异地轨迹', () => {
  const sample = { ...previewFrame.current!, lng:114.042612, lat:35.305925 }
  const [x,y] = pixel(sample)
  assert.ok(x>2000 && x<2200 && y>1840 && y<1980)
  assert.ok(pixel({...sample,lng:114.0425})[0]<x)
  assert.ok(isMailang([sample]))
  assert.ok(!isMailang([{...sample,lat:30}]))
  assert.ok(!isMailang([]))
})
import { Vector3 } from 'three'
import { wheelPose, buildKerbs } from '../src/mailang/kerb'
import { Scene } from 'three'
test('路肩仅在弯内抬升，压左肩时车身左高右低，重复定位一致',()=>{
 const height=buildKerbs(new Scene(),20,Array(20).fill(.3),(i,d,h)=>new Vector3(d,h,i*.45))
 const forward=new Vector3(0,0,-1)
 const flat=wheelPose(new Vector3(0,0,4),forward,height)
 assert.deepEqual(flat,{lift:0,pitch:0,roll:0})
 assert.equal(height(-5.3,4),0)
 const p=new Vector3(5.8,0,4)
 const pose=wheelPose(p,forward,height)
 assert.ok(pose.lift>.01&&pose.lift<.04&&pose.roll<0)
 assert.deepEqual(wheelPose(p,forward,height),pose)
})
import { buildPath } from '../src/mailang/path'
test('三维行车线消除直道锯齿，保留过线位置和原始日志', () => {
  const pts = Array.from({length:61},(_,i)=>({t:i*100,p:new Vector3(i*1.6,0,i%2?.05:-.05)}))
  const raw = buildPath(pts,'原始'), smooth = buildPath(pts,'柔顺')
  assert.equal(raw(3000).z,-.05)
  assert.ok(Math.abs(smooth(3000).z)<.005)
  assert.deepEqual(smooth(0),pts[0].p)
  assert.deepEqual(smooth(6000),pts[60].p)
  const v = smooth(2790)
  smooth(4500).normalize()
  assert.deepEqual(smooth(2790),v)
  assert.equal(pts[30].p.z,-.05)
})
test('三维平滑保留二次弯线，缺失日志区间保持线性', () => {
  const pts = Array.from({length:31},(_,i)=>({t:i*100,p:new Vector3(i,0,.015*i*i)}))
  const smooth = buildPath(pts,'柔顺')
  assert.ok(smooth(1500).distanceTo(pts[15].p)<1e-6)
  const gap = buildPath([...pts,{t:4100,p:new Vector3(41,0,40)}],'柔顺')
  assert.equal(gap(3550).x,35.5)
  assert.deepEqual(gap(2900),smooth(2900))
})
import { dynamics, wheelRig, spin } from '../src/mailang/motion'
import { Group, Mesh, BoxGeometry } from 'three'
test('三维回放按里程转轮，前轮随弯道转向，拖回原位置时恢复姿态', () => {
  const points = [sample(0), {...sample(1000), distance:10}]
  const curve = (t:number) => new Vector3(t*t/1e5,0,-t/100)
  const m = dynamics(points,500,curve)
  assert.equal(m.distance,5)
  assert.ok(m.steer<0)
  const kart = new Group()
  assert.equal(wheelRig(kart).length,0)
  for(const x of [-.5,.5]) for(const z of [-.5,.5]){
    const tire=new Mesh(new BoxGeometry(.2,.3,.3))
    tire.name='Tire'
    tire.position.set(x,.158,z)
    kart.add(tire)
  }
  const wheels=wheelRig(kart)
  assert.equal(wheels.length,4)
  spin(wheels,m.distance,m.steer)
  for(const w of wheels){
    assert.ok(Math.abs(w.center.y-w.r)<1e-6)
    assert.equal(w.pivot.rotation.y,w.front?m.steer:0)
    assert.equal(w.pivot.rotation.x,-5/w.r)
  }
  spin(wheels,0,0)
  assert.ok(wheels.every(w=>w.pivot.quaternion.w===1))
  assert.deepEqual(dynamics(points,500,curve),m)
})
import { registerLaps } from '../src/mailang/registration'
import { road as mailangRoad } from '../src/tracks/mailang'
test('麦浪多圈校正只估计整圈平移，不修改日志或用单圈猜偏移', () => {
  const laps = [0,0,0,0,1].map(dx=>({samples:mailangRoad.map(([x,y],i)=>{
    const u=x-2080.98+15*dx,v=y-1894.28
    const det=15.07258*14.8641+.22339*.13298
    return {...sample(i*200), lng:114.042612+(14.8641*u+.22339*v)/det/90950,
      lat:35.305925-(15.07258*v-.13298*u)/det/110950}
  })}))
  const original = JSON.stringify(laps)
  assert.equal(registerLaps(laps.slice(0,1)).size,0)
  const delta = registerLaps(laps).get(laps[4].samples)!
  assert.ok(Math.abs(delta.x-1)<.02 && Math.abs(delta.y)<.02)
  assert.equal(JSON.stringify(laps),original)
})
test('麦浪远端回头弯出口连续转向',()=>{
  for(let i=246;i<=255;i++){
    const [a,b,c]=mailangRoad.slice(i-1,i+2)
    assert.ok((b[0]-a[0])*(c[1]-b[1])>(b[1]-a[1])*(c[0]-b[0]))
  }
})
test('手机和桌面模式 iPad 不限制系统文件选择器，电脑保留格式筛选', () => {
  for (const types of ['.mp4,.mov,video/*,.dlap,.vbo', '.dlap,.vbo', '.mp4,.mov', '.json']) {
    for (const userAgent of ['Linux; Android 14; OPPO', 'iPhone', 'iPad', 'Macintosh; Intel Mac OS X'])
      assert.equal(pickerAccept(types, { userAgent, maxTouchPoints: 5 }), undefined)
    for (const userAgent of ['Windows NT 10.0', 'Macintosh; Intel Mac OS X'])
      assert.equal(pickerAccept(types, { userAgent, maxTouchPoints: 0 }), types)
  }
})
test('工作台仅把两份 GPS 日志转到对比页，视频配对仍走原入口', () => {
  const files = (...names: string[]) => names.map(name => ({ name } as File))
  assert.ok(isGpsPair(files('A.DLAP', 'B.dlap')))
  assert.ok(isGpsPair(files('A.vbo', 'B.dlap')))
  assert.ok(isGpsPair(files('A.VBO', 'B.vbo')))
  assert.ok(!isGpsPair(files('A.dlap')))
  assert.ok(!isGpsPair(files('A.dlap', 'B.mp4')))
  assert.ok(!isGpsPair(files('A.dlap', 'B.vbo', 'C.dlap')))
})
test('单视频素材入口按文件类型识别，顺序无关，同类重复或混入未知文件时整批拒绝', () => {
  const file = (name: string) => ({ name, type: '' } as File)
  const video = file('原片.MOV'), log = file('比赛.DLAP')
  assert.deepEqual(selectMedia([video, log]), { video, log })
  assert.deepEqual(selectMedia([log, video]), { video, log })
  assert.deepEqual(selectMedia([video]), { video, log: undefined })
  assert.deepEqual(selectMedia([log]), { video: undefined, log })
  for (const files of [[video, file('2.mp4')], [log, file('2.vbo')], [video, file('1.txt')]])
    assert.ok('error' in selectMedia(files))
})
test('内嵌定位需要有效的坐标和时间跨度，仅有加速度时不启用 GPS', () => {
  const vt = {
    device: 'gopro' as const, model: 'HERO', hasGps: true, durationSec: 1, sampleCount: 2,
    accel: { t: [], mag: [], rate: 0, source: 'gopro' as const },
    samples: [sample(1000), sample(2000)],
  }
  assert.equal(embeddedGps(vt)?.meta.startTime, 1000)
  assert.equal(embeddedGps(null), undefined)
  assert.equal(embeddedGps({ ...vt, hasGps: false }), undefined)
  assert.equal(embeddedGps({ ...vt, samples: [sample(0), sample(0)] }), undefined)
  assert.equal(embeddedGps({ ...vt, samples: vt.samples.map(s => ({ ...s, lat: 0, lng: 0 })) }), undefined)
})
function gpsFixture() {
  const samples = [sample(0), sample(100), sample(200, 2, 50), sample(300, 2, 150),
    sample(400, 2, 250), sample(500, 3, 50), sample(600, 3, 150)]
  return {samples,meta:{startTime:0,endTime:600,duration:600,relativeTime:true,
    source:'test',model:'test',sampleRate:10,columns:[],count:samples.length}}
}
test('单圈无缓冲时插值保留两个冲线点，再次导出仍可完整复盘',()=>{
  const raw=gpsFixture()
  const clip=unpackGps(packGps(raw,150,450))
  assert.deepEqual(clip.samples.map(s=>s.t),[150,200,300,400,450])
  assert.equal(clip.meta.relativeTime,true)
  const again=unpackGps(packGps(clip,150,450))
  assert.equal(createSession(again).bestLap?.lapNum,2)
  assert.equal(createSession(again).bestLap?.lapTime,.3)
  assert.equal(savedLag(again,raw.samples),-.15)
})
test('片头无定位时保留时间差，拒绝不同轨迹、空区间和损坏的 GPS 块',()=>{
  const raw=gpsFixture()
  const bytes=packGps(raw,-250,550)
  const clip=unpackGps(bytes)
  assert.equal(clip.samples[0].t,0)
  assert.equal(savedLag(clip,raw.samples),.25)
  assert.throws(()=>savedLag(clip,raw.samples.map(s=>({...s,lat:31}))))
  assert.throws(()=>packGps(raw,700,800))
  assert.throws(()=>unpackGps(bytes.slice(0,-1)))
  bytes[24]=9
  assert.throws(()=>unpackGps(bytes))
})
if (failures) process.exitCode = 1

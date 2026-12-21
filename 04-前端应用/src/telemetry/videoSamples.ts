import type { VideoSample } from './types'

/** 派生 heading / distance / 加速度 / G（与 dlap.js enrichSamples 思路一致） */
export function enrichVideoSamples(s: VideoSample[], hasHeading = false) {
  if (s.length < 2) return
  const G = 9.80665
  if (!hasHeading) deriveHeading(s)
  let dist = 0
  for (let i = 0; i < s.length; i++) {
    const cur = s[i]
    if (i > 0) {
      const prev = s[i - 1]
      dist += haversine(prev.lat, prev.lng, cur.lat, cur.lng)
      const dt = (cur.t - prev.t) / 1000
      const dv = (cur.speed - prev.speed) / 3.6
      cur.acceleration = dt > 0 ? dv / dt : 0
      cur.gLong = cur.acceleration / G
      const dh = angleDelta(prev.heading, cur.heading) * Math.PI / 180
      const omega = dt > 0 ? dh / dt : 0
      const v = cur.speed / 3.6
      cur.gLat = (v * omega) / G
    }
    cur.distance = dist
  }
}

function haversine(la1: number, lo1: number, la2: number, lo2: number): number {
  const R = 6371000, toR = Math.PI / 180
  const dLa = (la2 - la1) * toR, dLo = (lo2 - lo1) * toR
  const a = Math.sin(dLa / 2) ** 2 + Math.cos(la1 * toR) * Math.cos(la2 * toR) * Math.sin(dLo / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)))
}
function bearing(la1: number, lo1: number, la2: number, lo2: number): number {
  const toR = Math.PI / 180
  const φ1 = la1 * toR, φ2 = la2 * toR, Δλ = (lo2 - lo1) * toR
  const y = Math.sin(Δλ) * Math.cos(φ2)
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ)
  return ((Math.atan2(y, x) * 180 / Math.PI) + 360) % 360
}
function angleDelta(a: number, b: number): number {
  let d = b - a
  while (d > 180) d -= 360
  while (d <= -180) d += 360
  return d
}

function deriveHeading(s: VideoSample[]) {
  // heading：中心差分方位角
  for (let i = 0; i < s.length; i++) {
    const a = s[Math.max(0, i - 1)]
    const b = s[Math.min(s.length - 1, i + 1)]
    s[i].heading = bearing(a.lat, a.lng, b.lat, b.lng)
  }
}

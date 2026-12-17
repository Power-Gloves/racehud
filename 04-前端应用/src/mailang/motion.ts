import * as T from 'three'
import type { Sample } from '../types'
import { interpolateSampleAt } from '../telemetry/laps'

export function dynamics(
  samples: Sample[],
  time: number,
  at: (t: number) => T.Vector3,
) {
  const a = at(time - 300),
    p = at(time),
    b = at(time + 300)
  const length = a.distanceTo(b)
  const cross = p
    .clone()
    .sub(a)
    .normalize()
    .cross(b.clone().sub(p).normalize()).y
  const steer =
    length > 0.5
      ? T.MathUtils.clamp(Math.atan((2 * 1.06 * cross) / length), -0.44, 0.44)
      : 0
  let lat = 0,
    long = 0
  for (const dt of [-200, -100, 0, 100, 200]) {
    const s = interpolateSampleAt(samples, time + dt)!
    lat += (s.gLat || 0) / 5
    long += (s.gLong || 0) / 5
  }
  const sample = interpolateSampleAt(samples, time)!
  const distance = sample.distance - samples[0].distance
  return {
    speed: sample.speed,
    distance,
    steer,
    lat: T.MathUtils.clamp(lat, -1.5, 1.5),
    long: T.MathUtils.clamp(long, -1, 1),
  }
}

export function wheelRig(group: T.Group) {
  // 在模型挂到赛道之前，把独立轮胎及其轮毂绑定到共用的轴心。
  group.updateMatrixWorld(true)
  const parts: { mesh: T.Mesh; center: T.Vector3; r: number }[] = []
  group.traverse((o) => {
    if (!(o instanceof T.Mesh)) return
    o.castShadow = true
    if (
      /steering|^S_Wheel/i.test(o.name) ||
      !/tire|tyre|slick|rim|wheel_/i.test(o.name)
    )
      return
    const box = new T.Box3().setFromObject(o, true)
    const center = box.getCenter(new T.Vector3()),
      size = box.getSize(new T.Vector3())
    if (Math.abs(center.x) < 0.32 || Math.abs(center.z) < 0.23 || size.x > 0.4)
      return
    parts.push({ mesh: o, center, r: size.y / 2 })
  })
  const axles = parts.filter(
    (o) =>
      o.r > 0.096 && o.r < 0.25 && /tire|tyre|slick|wheel_/i.test(o.mesh.name),
  )
  if (axles.length !== 4) return []
  const origin = new T.Group()
  origin.add(group)
  const wheels = axles.map(({ center, r }) => {
    const pivot = new T.Group()
    origin.add(pivot)
    pivot.position.copy(center)
    pivot.updateMatrixWorld()
    for (const { mesh, center: c } of parts) {
      if (c.distanceTo(center) < r * 1.23) pivot.attach(mesh)
    }
    // 用轮胎下缘对齐地面，保留模型中较大的有意偏移。
    const gap = center.y - r - group.position.y
    if (Math.abs(gap) < 0.03) {
      pivot.position.y -= gap
      center.y -= gap
    }
    group.attach(pivot)
    return { pivot, r, front: center.z < 0, center }
  })
  origin.remove(group)
  return wheels
}
export type Wheels = ReturnType<typeof wheelRig>
export function spin(wheels: Wheels, distance: number, angle: number) {
  for (const w of wheels)
    w.pivot.rotation.set(-distance / w.r, w.front ? angle : 0, 0, 'YXZ')
}

import { Vector3 } from 'three'
import type { Run } from '../tracks/sessions'
import { compareAt } from '../tracks/comparison'
import { smartShot } from './smartShot'

export type CameraPose = { eye: Vector3; aim: Vector3 }

// 按原始圈时间对称采样，裁剪片段和切换输出帧率都不会改变同一时刻的镜头。
export function movieCamera(pair: Run[], distance: boolean, aspect: number, orbit: boolean) {
  const [a, b] = pair
  const limit = distance ? a.axis.duration : Math.max(a.axis.duration, b.axis.duration)
  function sample(t: number) {
    const { times } = compareAt(a.axis, b.axis, t, distance)
    const ta = Math.min(a.item.lap.endT, a.item.lap.startT + times[0] * 1000)
    const tb = Math.min(b.item.lap.endT, b.item.lap.startT + times[1] * 1000)
    const segment = a.path(ta)
    const other = b.path(tb)?.at(tb)
    if (!segment || !other) return
    const p = segment.at(ta)
    const shot = smartShot(segment, ta, p.distanceTo(other) / 2, aspect)
    const aim = p.lerp(other, 0.5).addScaledVector(shot.heading, shot.lead)
    return { aim, ...shot }
  }
  return (t: number): CameraPose | undefined => {
    const center = sample(t)
    if (!center) return
    const aim = new Vector3()
    const heading = new Vector3()
    let weight = 0, range = 0
    for (let i = -6; i <= 6; i++) {
      const time = t + i / 15
      if (time < 0 || time > limit) continue
      const s = i ? sample(time) : center
      if (!s) continue
      // 圈首尾逐渐减小边界样本权重，避免离散增减样本造成镜头跳动。
      const edge = Math.min(1, time * 15, (limit - time) * 15)
      const w = Math.exp(-i * i / 13) * (i ? edge : 1)
      aim.addScaledVector(s.aim, w)
      heading.addScaledVector(s.heading, w)
      range += s.distance * w
      weight += w
    }
    aim.divideScalar(weight)
    if (heading.lengthSq() < 1e-8) heading.set(0, 0, 1)
    // 连续侧移、升降，替代每五秒切一次机位。
    const yaw = orbit ? 0.46 * Math.sin(t * Math.PI / 8) : 0
    const pitch = orbit ? 0.68 - 0.14 * Math.cos(t * Math.PI / 6) : 0.57
    const arm = heading.normalize().applyAxisAngle(new Vector3(0, 1, 0), yaw)
    arm.multiplyScalar(-Math.cos(pitch))
    arm.y = Math.sin(pitch)
    const eye = aim.clone().addScaledVector(arm, range / weight)
    return { eye, aim }
  }
}

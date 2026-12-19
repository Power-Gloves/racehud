import { Vector3 } from 'three'
import type { Run } from '../tracks/sessions'
import { compareAt } from '../tracks/comparison'
import { smartShot } from './smartShot'

export type CameraPose = { eye: Vector3; aim: Vector3 }

// 过线前共用倒计时。距离同步在终点后按各自冲线时刻继续，时间同步保持同一时钟。
export function movieState(pair: Run[], distance: boolean, t: number) {
  const [a, b] = pair
  const limit = distance ? a.axis.duration : Math.max(a.axis.duration, b.axis.duration)
  const clock = Math.min(limit, Math.max(0, t))
  const state = compareAt(a.axis, b.axis, clock, distance)
  const times = pair.map(({ item: { lap }, path }, i) => {
    const offset = distance ? state.times[i] + (t - clock) : t
    const last = path(lap.endT)?.end ?? lap.endT
    return Math.min(last, lap.startT + offset * 1000)
  })
  return { ...state, clock, stamps: times, limit }
}

// 按原始圈时间对称采样，裁剪片段和切换输出帧率都不会改变同一时刻的镜头。
export function movieCamera(pair: Run[], distance: boolean, aspect: number, style: string, start = 0, end = 0) {
  const [a, b] = pair
  const lower = Math.min(0, start)
  const limit = Math.max(end, distance ? a.axis.duration : Math.max(a.axis.duration, b.axis.duration))
  function sample(t: number) {
    const { stamps: [ta, tb] } = movieState(pair, distance, t)
    const segment = a.path(ta)
    const other = b.path(tb)?.at(tb)
    if (!segment || !other) return
    const p = segment.at(ta)
    const radius = p.distanceTo(other) / 2
    const shot = smartShot(segment, ta, radius, aspect)
    const aim = p.lerp(other, 0.5).addScaledVector(shot.heading, shot.lead)
    return { aim, radius, ...shot }
  }
  // 环拍锁定起始方向，避免急弯时车头转向与环绕角速度叠加。
  const axis = style === '绕车环拍' ? sample(start)?.heading : undefined
  return (t: number): CameraPose | undefined => {
    const center = sample(t)
    if (!center) return
    const aim = new Vector3()
    const heading = new Vector3()
    let weight = 0, range = 0
    for (let i = -6; i <= 6; i++) {
      const time = t + i / 15
      if (time < lower || time > limit) continue
      const s = i ? sample(time) : center
      if (!s) continue
      // 圈首尾逐渐减小边界样本权重，避免离散增减样本造成镜头跳动。
      const edge = Math.min(1, (time - lower) * 15, (limit - time) * 15)
      const w = Math.exp(-i * i / 13) * (i ? edge : 1)
      aim.addScaledVector(s.aim, w)
      heading.addScaledVector(s.heading, w)
      range += s.distance * w
      weight += w
    }
    aim.divideScalar(weight)
    if (heading.lengthSq() < 1e-8) heading.set(0, 0, 1)
    const elapsed = t - start
    let yaw = 0, pitch = 0.57, zoom = 1
    if (style === '自动运镜') {
      yaw = 0.46 * Math.sin(t * Math.PI / 8)
      pitch = 0.68 - 0.14 * Math.cos(t * Math.PI / 6)
    } else if (style === '无人机跟拍') {
      // 高位斜后方掠过，随升高逐渐展开前方赛道。
      const rise = (1 + Math.cos(elapsed * Math.PI / 8)) / 2
      pitch = 0.78 + 0.32 * rise
      zoom = 1.32 + 0.48 * rise
      yaw = 0.48 * Math.sin(elapsed * Math.PI / 10)
      aim.addScaledVector(heading.normalize(), 0.2 + 0.5 * rise)
    } else if (style === '绕车环拍') {
      aim.addScaledVector(heading.normalize(), -center.lead)
      if (axis?.lengthSq()) heading.copy(axis)
      yaw = elapsed * Math.PI / 7
      pitch = 0.58 + 0.11 * Math.sin(yaw)
      zoom = 1.04 + 0.06 * Math.cos(yaw)
    }
    const arm = heading.normalize().applyAxisAngle(new Vector3(0, 1, 0), yaw)
    arm.multiplyScalar(-Math.cos(pitch))
    arm.y = Math.sin(pitch)
    // 横屏下方的计时条占据约四分之一高度；两车拉开时把构图中心上移。
    const span = Math.max(zoom * range / weight, (center.radius + 1.6) / (0.24 * Math.min(aspect, 1)))
    if (aspect >= 1) {
      const reserve = Math.max(0, Math.min(1, (span - 18) / 14))
      const horizontal = new Vector3(arm.x, 0, arm.z).normalize()
      aim.addScaledVector(horizontal, reserve * span * 0.06)
    }
    const eye = aim.clone().addScaledVector(arm, span)
    return { eye, aim }
  }
}

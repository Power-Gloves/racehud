import { chiyuan, isChiyuan } from '../tracks/chiyuan'
import type { Track } from '../tracks/coordinates'

// 以铺装边缘加路肩为界，赤鸢四种走法共享同一个场地和构图。
export function overviewBounds(track: Track) {
  let left = Infinity, right = -Infinity, far = Infinity, near = -Infinity
  for (const layout of isChiyuan(track) ? chiyuan : [track]) {
    for (const p of layout.sections) {
      const margin = Math.max(p.left, p.right) + 2
      left = Math.min(left, p.x - margin)
      right = Math.max(right, p.x + margin)
      far = Math.min(far, p.y - margin)
      near = Math.max(near, p.y + margin)
    }
  }
  return { left, right, far, near }
}

export function overviewPose(
  { left, right, far, near }: ReturnType<typeof overviewBounds>,
  aspect: number, fov: number, top: boolean, height: number,
) {
  const halfW = (right - left) / 2
  const halfD = (near - far) / 2
  const slope = Math.tan(fov * Math.PI / 360)
  const pitch = top ? Math.PI / 2 - 0.00001 : 0.92
  const sin = Math.sin(pitch), cos = Math.cos(pitch)
  // 为顶部镜头栏和底部提示留空间。透视下近端较宽，按近端求水平距离。
  const upper = 1 - 2 * Math.min(0.19, Math.max(0.08, 54 / height))
  // 横向较长的场地容易与左下角小地图重叠，优先利用上方空白。
  const narrow = aspect * height < 600
  const bottom = narrow ? 154 : halfW > halfD * 1.6 ? 126 : 48
  // 横屏成片下方有计时栏，完整路面要在其上方。
  const lower = height === Infinity && aspect >= 1
    ? 0.47
    : 1 - 2 * Math.min(narrow ? 0.36 : 0.22, Math.max(0.075, bottom / height))
  const depth = halfD * cos
  const distance = Math.max(
    halfW / (aspect * slope * 0.92) + depth,
    (2 * halfD * sin / slope + (lower - upper) * depth) / (upper + lower),
  )
  // 令远端和近端的投影在可用画面内等距居中。
  const shift = -((lower - upper) * slope * (distance ** 2 - depth ** 2) / 2 -
    halfD * sin * depth) / distance
  return {
    x: (left + right) / 2,
    z: (near + far) / 2 + shift / sin,
    distance: distance - shift * cos / sin,
    sin, cos,
  }
}

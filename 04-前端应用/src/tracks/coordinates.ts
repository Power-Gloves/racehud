export interface Fix {
  lat: number
  lng: number
}
export interface Point {
  x: number
  y: number
}
export interface Frame {
  origin: Fix
  project: (p: Fix) => Point
}
export const valid = (p: Fix) =>
  Number.isFinite(p.lat) &&
  Number.isFinite(p.lng) &&
  Math.abs(p.lat) <= 90 &&
  Math.abs(p.lng) <= 180

// WGS84 切平面的一阶近似，仅用于场地尺度。x 向东，y 向南以匹配三维场景的 z 轴。
export function localFrame(origin: Fix): Frame {
  if (!valid(origin) || Math.abs(origin.lat) > 89.99)
    throw Error('无效的场地原点')
  const { lat, lng } = origin
  const rad = Math.PI / 180,
    phi = lat * rad,
    q = 1 - 0.00669437999014 * Math.sin(phi) ** 2
  const east = (6378137 * rad * Math.cos(phi)) / Math.sqrt(q),
    south = (6378137 * rad * 0.99330562000986) / q ** 1.5
  return {
    origin: { lat, lng },
    project: (p) => ({ x: (p.lng - lng) * east, y: (lat - p.lat) * south }),
  }
}
export type Section = Point & { left: number; right: number }
export interface Track {
  id: string
  version: string
  name: string
  layout: string
  direction: 'forward' | 'reverse'
  frame: Frame
  // 第一个断面为沿程零点，按行驶方向排序，左右宽度单位为米。
  sections: readonly Section[]
  // 连续发卡弯优先按几何距离测侧向偏差，保留跳段与逆向检查。
  preferNearestEdge?: boolean
  source: 'aerial' | 'survey' | 'model'
}

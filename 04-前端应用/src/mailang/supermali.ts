import * as T from 'three'
import type { Track } from '../tracks/coordinates'
import { maliKerb } from '../tracks/supermali'

// 场地局部米制坐标。平面布置参考日间航拍和夜场视频，高度为示意。
export function dressSupermali(
  scene: T.Scene,
  road: Track['sections'],
  dirs: T.Vector3[],
  length: number,
) {
  const parts: { matrix: T.Matrix4; color: number }[] = []
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
    yaw = 0,
  ) {
    const matrix = new T.Matrix4()
      .makeRotationY(yaw)
      .scale(new T.Vector3(w, h, d))
      .setPosition(x, y, z)
    parts.push({ matrix, color })
  }
  function station(s: number, side = 0) {
    const i =
      Math.round((((s + length) % length) * road.length) / length) % road.length
    const a = road[i],
      dir = dirs[i]
    return {
      x: a.x + side * dir.z,
      z: a.y - side * dir.x,
      yaw: Math.atan2(dir.x, dir.z),
      a,
    }
  }
  const white = 0xf4efe2,
    dark = 0x27323b
  // 两处黄色铺装在可压路肩外。只画地面，不改变定位和车轮接触高度。
  const apron: number[] = []
  for (const [side, start, end, width] of [
    [-1, 196, 211, 2.0],
    [1, 500, 520, 2.35],
  ]) {
    const first = Math.floor((start * road.length) / length)
    const last = Math.ceil((end * road.length) / length)
    const row = (i: number) => {
      const p = road[i],
        d = dirs[i]
      const edge = (side > 0 ? p.left : p.right) + maliKerb(i, side)
      const spread = width * Math.sin((Math.PI * (i - first)) / (last - first))
      return [edge - 0.08, edge + spread].map((w) => [
        p.x + d.z * side * w,
        0.059,
        p.y - d.x * side * w,
      ])
    }
    let [a, b] = row(first)
    for (let i = first + 1; i <= last; i++) {
      const [c, d] = row(i)
      apron.push(...a, ...b, ...c, ...c, ...b, ...d)
      a = c
      b = d
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(apron, 3))
  scene.add(
    new T.Mesh(
      geometry,
      new T.MeshBasicMaterial({ color: 0xd9af48, side: T.DoubleSide }),
    ),
  )
  function mark(s: number, side: number, w: number, d: number, color = white) {
    const q = station(s, side)
    box(q.x, 0.084, q.z, w, 0.01, d, color, q.yaw)
  }
  for (let i = 0; i < 24; i++) {
    for (let j = 0; j < 2; j++)
      mark(-0.4 * j, (i - 11.5) * 0.37, 0.37, 0.4, (i + j) % 2 ? dark : white)
  }
  for (let i = 0; i < 24; i++) {
    const s = -2 - i * 2,
      d = i % 2 ? 2 : -2
    mark(s, d, 1.9, 0.12)
    for (const sign of [-1, 1]) mark(s - 0.4, d + sign * 0.9, 0.1, 0.85)
  }
  // 计时架、后直道跨线桥
  for (const [s, color] of [
    [0, 0xc62f34],
    [817, 0x475465],
  ]) {
    for (const side of [-6.6, 6.6]) {
      const q = station(s, side)
      box(q.x, 2.5, q.z, 0.3, 5, 0.4, white, q.yaw)
    }
    const q = station(s)
    box(q.x, 5, q.z, 13.7, 1, 0.65, color, q.yaw)
    box(q.x, 5.55, q.z, 13.9, 0.13, 0.75, white, q.yaw)
  }
  // 右侧发车棚、单层车库和南侧维修通道
  box(76, 0.01, -12, 17, 0.04, 60, 0x929592)
  box(79, 1.75, -12, 6, 3.5, 52, 0x616e79)
  box(77, 3.65, -12, 11, 0.3, 53, 0xdaddda)
  for (let i = -37; i <= 13; i += 5) {
    box(72, 1.75, i, 0.19, 3.5, 0.19, white)
    box(75.9, 1.3, i, 0.3, 2.6, 4.2, dark)
  }
  // 支路在两处开口以下接入主路，沿车棚侧平行延伸。
  const pit = new T.Shape()
  pit.moveTo(-17, -66)
  pit.lineTo(-8, -66)
  pit.quadraticCurveTo(-5, -71, 0, -71.4)
  pit.lineTo(48, -74.4)
  pit.quadraticCurveTo(65, -75, 63, -54)
  pit.lineTo(67.5, -48)
  pit.bezierCurveTo(72, -75, 66, -82, 48, -81)
  pit.lineTo(-16, -77)
  pit.closePath()
  const lane = new T.Mesh(
    new T.ShapeGeometry(pit),
    new T.MeshBasicMaterial({ color: 0x50565e, side: T.DoubleSide }),
  )
  lane.rotation.x = -Math.PI / 2
  lane.position.y = 0.054
  scene.add(lane)
  for (const [x, z] of [
    [11.83, 12.23],
    [52.6, 12.85],
    [-3.5, 37],
    [-65, -56],
    [-42.57, 17.18],
    [-37.42, -55.76],
  ]) {
    box(x, 4.4, z, 0.18, 8.8, 0.18, 0xa2a8aa)
    box(x, 8.8, z, 2.1, 0.28, 0.74, dark)
    for (const dx of [-0.7, 0, 0.7])
      box(x + dx, 8.8, z, 0.54, 0.23, 0.78, 0xffffd9)
  }
  const mesh = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshStandardMaterial(),
    parts.length,
  )
  parts.forEach(({ matrix, color }, i) => {
    mesh.setMatrixAt(i, matrix)
    mesh.setColorAt(i, new T.Color(color))
  })
  scene.add(mesh)
  const tyres: T.Matrix4[] = []
  for (const [start, end] of [
    [881, length + 125],
    [158, 196],
    [708, 769],
  ]) {
    // 按外沿实际弧长排轮胎。中心线采样间距在弯内外不同，跨起点连续布置。
    const edge = (s: number) => {
      const q = station(s, -station(s).a.right - 1.45)
      return new T.Vector3(q.x, 0, q.z)
    }
    let a = edge(start)
    let gap = 0
    for (let s = start + 0.4; s < end; s += 0.4) {
      const b = edge(s)
      const distance = a.distanceTo(b)
      for (; gap < distance; gap += 0.8) {
        const at = a.clone().lerp(b, gap / distance)
        for (const h of [0.13, 0.36])
          tyres.push(new T.Matrix4().makeTranslation(at.x, h, at.z))
      }
      gap -= distance
      a = b
    }
  }
  const wall = new T.InstancedMesh(
    new T.TorusGeometry(0.29, 0.105, 6, 12).rotateX(Math.PI / 2),
    new T.MeshStandardMaterial({ color: 0x242529 }),
    tyres.length,
  )
  tyres.forEach((m, i) => wall.setMatrixAt(i, m))
  scene.add(wall)
}

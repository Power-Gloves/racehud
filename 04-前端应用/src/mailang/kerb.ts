import * as T from 'three'

// 轮胎和尾迹共用实际路肩网格。按 2 米网格索引三角形，避免逐帧扫描整条赛道。
export function buildKerbs(
  scene: T.Scene,
  count: number,
  bend: number[],
  offset: (i: number, d: number, h: number) => T.Vector3,
) {
  const pos: number[] = [],
    colors: number[] = []
  const cells = new Map<number, T.Triangle[]>()
  const cell = (x: number) => Math.floor(x / 2)
  const key = (x: number, z: number) => x * 1024 + z
  function triangle(a: T.Vector3, b: T.Vector3, c: T.Vector3, color: T.Color) {
    for (const p of [a, b, c]) {
      pos.push(p.x, p.y, p.z)
      colors.push(color.r, color.g, color.b)
    }
    const tri = new T.Triangle(a, b, c)
    for (
      let x = cell(Math.min(a.x, b.x, c.x));
      x <= cell(Math.max(a.x, b.x, c.x));
      x++
    ) {
      for (
        let z = cell(Math.min(a.z, b.z, c.z));
        z <= cell(Math.max(a.z, b.z, c.z));
        z++
      ) {
        const id = key(x, z)
        if (!cells.has(id)) cells.set(id, [])
        cells.get(id)!.push(tri)
      }
    }
  }
  for (const side of [-1, 1]) {
    const active = (i: number) => bend[(i + count) % count] * side > 0.16
    // 每块路肩两端略低，首尾收坡，外侧带倒角。
    function section(i: number) {
      const ramp =
        !active(i - 1) || !active(i)
          ? 0
          : !active(i - 2) || !active(i + 1)
            ? 0.55
            : 1
      const rise = ramp * (i % 3 === 0 ? 0.054 : 0.078)
      return [
        offset(i, side * 4.78, 0.068),
        offset(i, side * 5.08, 0.068 + rise * 0.77),
        offset(i, side * 5.44, 0.068 + rise),
        offset(i, side * 5.55, 0.068),
      ]
    }
    for (let i = 0; i < count; i++) {
      if (!active(i)) continue
      const a = section(i),
        b = section(i + 1)
      for (let j = 0; j < 3; j++) {
        const color = new T.Color(Math.floor(i / 3) % 2 ? 0xf34337 : 0xfff9e9)
        color.multiplyScalar([0.84, 1, 0.48][j] * (i % 3 === 2 ? 0.85 : 1))
        triangle(a[j], b[j], b[j + 1], color)
        triangle(a[j], b[j + 1], a[j + 1], color)
      }
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  scene.add(
    new T.Mesh(
      geo,
      new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }),
    ),
  )
  return function height(x: number, z: number) {
    const candidates = cells.get(key(cell(x), cell(z)))
    if (!candidates) return 0
    let h = 0
    for (const { a, b, c } of candidates) {
      const bx = b.x - a.x,
        bz = b.z - a.z,
        cx = c.x - a.x,
        cz = c.z - a.z
      const det = bx * cz - bz * cx
      if (Math.abs(det) < 1e-9) continue
      const u = ((x - a.x) * cz - (z - a.z) * cx) / det,
        v = (bx * (z - a.z) - bz * (x - a.x)) / det
      if (u >= -1e-6 && v >= -1e-6 && u + v <= 1.000001)
        h = Math.max(h, a.y - 0.068 + u * (b.y - a.y) + v * (c.y - a.y))
    }
    return h
  }
}

export function wheelPose(
  p: T.Vector3,
  forward: T.Vector3,
  height: (x: number, z: number) => number,
) {
  // 估算轮距 1.08 m、轴距 1.06 m。轮胎接触面取加权平均，结果只取决于当前位置。
  function wheel(front: number, right: number) {
    const x = p.x + front * 0.53 * forward.x - right * 0.54 * forward.z
    const z = p.z + front * 0.53 * forward.z + right * 0.54 * forward.x
    const dx = 0.12 * forward.x,
      dz = 0.12 * forward.z
    return (
      0.5 * height(x, z) +
      0.125 *
        (height(x - dx, z - dz) +
          height(x + dx, z + dz) +
          height(x - dz, z + dx) +
          height(x + dz, z - dx))
    )
  }
  const fl = wheel(1, -1),
    fr = wheel(1, 1),
    rl = wheel(-1, -1),
    rr = wheel(-1, 1)
  return {
    lift: (fl + fr + rl + rr) / 4,
    pitch: Math.atan((fl + fr - rl - rr) / 2.12),
    roll: Math.atan((fr + rr - fl - rl) / 2.16),
  }
}

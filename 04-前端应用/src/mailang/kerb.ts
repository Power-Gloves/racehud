import * as T from 'three'

// 轮胎和尾迹共用实际路肩网格。按 2 米网格索引三角形，避免逐帧扫描整条赛道。
export function buildKerbs(
  scene: T.Scene,
  count: number,
  bend: number[],
  offset: (i: number, d: number, h: number) => T.Vector3,
  profile?: ((i: number, side: number) => number) & {
    transition?: (i: number, side: number) => boolean
    inset?: (i: number, side: number) => number
  },
  paintColor = 0x128bdd,
  blockLength?: number,
  alternateColor = 0xf2f2e8,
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
    const widths = bend.map((b, i) =>
      profile ? profile(i, side) : Number(b * side > 0.16),
    )
    const active = (i: number) => widths[(i + count) % count] > 0
    if (profile) {
      // 赤鸢直道宽板的外侧有横槽，弯心窄板平滑隆起。与车轮共用三角面。
      const ochre = new T.Color(0xba873d),
        paint = new T.Color(paintColor),
        white = new T.Color(alternateColor)
      const row = (i: number, t: number, w: number, rib: number) => {
        const next = widths[(i + 1) % count]
        const inset = profile.inset?.(w ? i : i + 1, side) ?? 0
        const start = Math.max(0, w - inset)
        const width = start + (Math.max(0, next - inset) - start) * t
        const ramp = Math.min(1, width / 0.4)
        const at = (f: number, h: number) => {
          const edge = profile.inset ? 4.85 + inset : 4.79
          const d = side * (edge + f * width),
            y = 0.068 + ramp * h
          return offset(i, d, y).lerp(offset(i + 1, d, y), t)
        }
        return [
          at(0, 0),
          at(0.17, 0.025),
          at(0.24, 0.041 + rib),
          at(0.94, 0.047 + rib),
          at(1, 0),
        ]
      }
      let distance = 0
      for (let i = 0; i < count; i++) {
        if (!active(i) && !active(i + 1)) {
          distance = 0
          continue
        }
        const block = blockLength
          ? Math.floor(distance / blockLength)
          : Math.floor(i / 4)
        if (blockLength) {
          const edge = side * 4.79
          distance += offset(i, edge, 0).distanceTo(offset(i + 1, edge, 0))
        }
        const w = widths[i],
          steps = w > 1 ? 4 : 1
        let a = row(i, 0, w, 0)
        for (let k = 1; k <= steps; k++) {
          const b = row(i, k / steps, w, steps > 1 && k % 2 ? 0.012 : 0)
          const tint = profile.transition?.(i, side)
            ? ochre
            : block % 2
              ? paint
              : white
          for (let j = 0; j < 4; j++) {
            const color = tint
              .clone()
              .multiplyScalar(
                [0.88, 1, j === 2 && steps > 1 && k % 2 === 0 ? 0.72 : 1, 0.51][
                  j
                ],
              )
            triangle(a[j], b[j], b[j + 1], color)
            triangle(a[j], b[j + 1], a[j + 1], color)
          }
          a = b
        }
      }
      continue
    }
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

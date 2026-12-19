import * as T from 'three'
import { chiyuan, roads, site } from '../tracks/chiyuan'
import type { Track } from '../tracks/coordinates'

// 航拍断面坐标，正侧为行驶方向左侧。宽度和斜切长度单位为米。
// 锚点投到各布局的等距中心线上，避免斜道按矩形裁切、弯道按曲率断开。
type Band = [
  side: number,
  start: Pair,
  end: Pair,
  width: number,
  entry: number,
  exit: number,
]
const common: Band[] = [
  // 发车直道外侧两段，中间缺口位于车棚正前方。第二段跨过计时线。
  [1, [315, 109], [510, 125], 2.05, 2.3, 3.1],
  [1, [719, 140], [957, 162], 2.15, 3, 3.6],
  [-1, [336, 111], [522, 126], 2.1, 2.8, 3.2],
  // 一弯至内场：内侧窄板，外侧宽板，斜向出口由窄变宽。
  [-1, [935, 158], [982, 246], 0.94, 1.1, 1.3],
  [1, [990, 224], [929, 333], 2.08, 2.5, 2.8],
  [-1, [937, 322], [866, 344], 0.88, 1.2, 1.2],
  [1, [865, 344], [737, 233], 1.78, 2.3, 3.6],
  [1, [765, 257], [711, 228], 1.22, 0.9, 1.4],
  [-1, [718, 232], [575, 222], 1.85, 2.1, 2.2],
  // 右下发卡，斜道、外直段和内缘分开。
  [1, [754, 489], [824, 487], 1.16, 1.2, 1.2],
  [1, [814, 490], [857, 472], 1.55, 1.6, 2.3],
  [1, [846, 477], [965, 420], 1.83, 2.1, 1.3],
  [-1, [951, 423], [939, 588], 0.96, 1.1, 1.2],
  [1, [1006, 433], [993, 559], 1.98, 2.6, 2.8],
  // 下直道错开支路、场地出口。左侧斜直道两边宽板不对称。
  [1, [951, 590], [661, 575], 1.83, 2.7, 2.2],
  [1, [542, 585], [405, 579], 1.83, 1.9, 2.2],
  [-1, [441, 582], [330, 452], 1.02, 1.3, 1.1],
  [1, [337, 438], [403, 297], 1.85, 1.8, 1.8],
  // 右板两端在航拍 v≈370、255，换算到斜直道中心线需扣除法向偏移。
  [-1, [372, 361], [426, 245], 1.93, 2, 1.7],
  // 西侧双回头弯
  [-1, [401, 192], [282, 204], 1.56, 1.9, 2.1],
  [1, [422, 259], [258, 272], 1.03, 1.4, 1.4],
  [1, [258, 263], [253, 338], 1.76, 2.1, 1.7],
  [-1, [255, 324], [154, 339], 0.85, 1.4, 1.1],
  [1, [157, 349], [147, 198], 1.94, 2.7, 2.5],
]
const branches: Record<'short' | 'long' | 'normal' | 'extended', Band[]> = {
  short: [
    [1, [603, 223], [590, 324], 0.97, 1.1, 1.2],
    // 右弯内侧沿弧线收窄，过弯心后才落地，避免宽板外缘在急弯处折返。
    [-1, [554, 316], [677, 365], 1.68, 2, 9.2],
    [1, [711, 441], [765, 491], 0.9, 1.1, 1.1],
  ],
  long: [
    [1, [485, 337], [555, 492], 1.04, 1.2, 1.4],
    [-1, [556, 493], [716, 488], 1.78, 2.3, 2.1],
  ],
  normal: [[-1, [147, 206], [261, 106], 1.05, 1.5, 1.1]],
  extended: [[-1, [136, 48], [224, 33], 0.9, 1.3, 1.2]],
}
export function shoulders(track: Track, only?: keyof typeof branches) {
  const n = chiyuan.indexOf(track) + 1
  const bands = only
    ? branches[only]
    : [
        ...common,
        ...branches[n < 3 ? 'long' : 'short'],
        ...branches[n % 2 ? 'extended' : 'normal'],
      ]
  const road = track.sections,
    count = road.length
  const widths = [new Float32Array(count), new Float32Array(count)]
  function index([u, v]: Pair) {
    const { x, y } = site(u, v)
    let min = Infinity,
      best = 0
    road.forEach((p, i) => {
      const d = (p.x - x) ** 2 + (p.y - y) ** 2
      if (d < min) {
        min = d
        best = i
      }
    })
    return best
  }
  for (const [side, a, b, width, entry, exit] of bands) {
    const start = index(a),
      span = (index(b) - start + count) % count
    const values = widths[side > 0 ? 1 : 0]
    for (let j = 1; j < span; j++) {
      const i = (start + j) % count
      values[i] = Math.max(
        values[i],
        width * Math.min(1, (j * 0.4) / entry, ((span - j) * 0.4) / exit),
      )
    }
  }
  const start = index([820, 489]),
    end = index([848, 477])
  return Object.assign(
    (i: number, side: number) => widths[side > 0 ? 1 : 0][i],
    {
      transition: (i: number, side: number) =>
        !only && side > 0 && i >= start && i < end,
    },
  )
}

type Pair = [number, number]
export function dressChiyuan(scene: T.Scene, track: Track) {
  const n = chiyuan.indexOf(track) + 1
  const blocks: T.Matrix4[] = [],
    colors: T.Color[] = []
  const blue = 0x1463be,
    ivory = 0xe7e9e4,
    steel = 0x354254
  function block(
    u: number,
    v: number,
    h: number,
    w: number,
    d: number,
    t: number,
    color: number,
    angle = 0,
  ) {
    const p = site(u, v)
    blocks.push(
      new T.Matrix4()
        .makeRotationY(-angle)
        .scale(new T.Vector3(w, t, d))
        .setPosition(p.x, h, p.y),
    )
    colors.push(new T.Color(color))
  }
  function curve(points: Pair[]) {
    return new T.CatmullRomCurve3(
      points.map(([u, v]) => {
        const { x, y } = site(u, v)
        return new T.Vector3(x, 0, y)
      }),
    )
  }
  // 关闭的支路仍保留沥青，低于当前路线，交叉口不重叠闪烁。
  function lane(
    points: Pair[],
    width: number,
    h = 0.048,
    offset = 0,
    color = 0x41464e,
    dash = false,
  ) {
    const line = curve(points),
      steps = Math.ceil(line.getLength() / 0.55)
    const vertices: number[] = [],
      indices: number[] = []
    for (let i = 0; i <= steps; i++) {
      const p = line.getPointAt(i / steps),
        v = line.getTangentAt(i / steps)
      for (const d of [offset - width / 2, offset + width / 2])
        vertices.push(p.x + v.z * d, h, p.z - v.x * d)
      const j = i * 2
      if (i < steps && (!dash || i % 4 < 2))
        indices.push(j, j + 1, j + 2, j + 1, j + 2, j + 3)
    }
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
    geo.setIndex(indices)
    scene.add(
      new T.Mesh(geo, new T.MeshBasicMaterial({ color, side: T.DoubleSide })),
    )
  }
  function barrier(a: Pair, b: Pair) {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      length = Math.hypot(dx, dy) / 5,
      k = Math.ceil(length / 1.25)
    for (let i = 0; i < k; i++) {
      const f = (i + 0.5) / k
      block(
        a[0] + dx * f,
        a[1] + dy * f,
        0.35,
        length / k,
        0.42,
        0.64,
        i % 2 ? blue : ivory,
        Math.atan2(dy, dx),
      )
    }
  }
  const { start, short, long, south, normal, extended, end } = roads
  const xy = ([u, v]: number[]): Pair => [u, v]
  lane(
    [start[start.length - 1], ...(n < 3 ? short : long), south[0]].map(xy),
    n < 3 ? 9 : 9.4,
  )
  lane(
    [south[south.length - 1], ...(n % 2 ? normal : extended), end[0]].map(xy),
    9.6,
  )
  if (n < 3) {
    barrier([556, 296], [549, 339])
    barrier([672, 421], [714, 402])
  } else {
    barrier([466, 320], [509, 342])
    barrier([671, 466], [673, 507])
  }
  if (n % 2) barrier([172, 119], [205, 155])
  else barrier([116, 79], [161, 76])
  const pit: Pair[] = [
    [143, 152],
    [109, 40],
    [107, -2],
    [116, -36],
    [142, -57],
    [178, -63],
    [215, -52],
    [244, -28],
    [276, 4],
    [312, 26],
    [365, 42],
    [794, 73],
    [960, 88],
    [1009, 148],
    [1001, 204],
  ]
  lane(pit, 5.8, 0.034)
  lane(pit, 0.13, 0.052, 0, ivory, true)
  for (const d of [-2.7, 2.7]) lane(pit, 0.11, 0.053, d, ivory)
  lane(
    [
      [121, 131],
      [152, 125],
      [185, 116],
      [221, 106],
      [257, 93],
    ],
    0.16,
    0.089,
    0,
    ivory,
    true,
  )
  const straight: Pair[] = [
    [225, 29],
    [235, 67],
    [258, 93],
    [288, 104],
    [540, 125],
    [764, 144],
  ]
  for (const d of [-2.75, -1, 1, 2.75]) lane(straight, 0.105, 0.083, d, ivory)
  for (let j = 0; j < 15; j++)
    for (const side of [-1, 1]) {
      const u = 748 - j * 26,
        v = 144 + (u - 764) * 0.084
      block(u, v + side * 9.35, 0.091, 0.12, 1.7, 0.012, ivory, 0.078)
      for (const dy of [5.2, 13.5])
        block(
          u - 2,
          v + side * dy - 0.16,
          0.091,
          0.86,
          0.12,
          0.012,
          ivory,
          0.078,
        )
    }
  for (let i = 0; i < 32; i++)
    for (let j = 0; j < 2; j++) {
      const v = (i - 15.5) * 1.65
      block(
        764 - v * 0.078 + j * 1.65,
        144 + v + j * 0.13,
        0.095,
        0.33,
        0.33,
        0.014,
        (i + j) % 2 ? ivory : 0x161920,
        0.078,
      )
    }
  // 车棚、计时牌、L 形场边楼及灯塔
  block(544, 10, 2.8, 104, 12, 0.6, steel, 0.078)
  block(544, 10, 3.17, 104, 12, 0.18, 0x617084, 0.078)
  block(544, 38, 2.48, 104, 0.23, 0.48, blue, 0.078)
  for (let u = 290; u <= 800; u += 30) {
    const v = 10 + (u - 544) * 0.078
    block(u, v + 27, 1.3, 0.23, 0.23, 2.6, ivory)
    block(u, v - 26, 1.3, 6, 0.25, 2.6, steel, 0.078)
  }
  for (const [u, v, w, d] of [
    [145, 548, 12, 34],
    [226, 604, 21, 12],
  ]) {
    block(u, v, 4, w, d, 8, 0x879397)
    block(u, v, 8.1, w + 0.6, d + 0.6, 0.35, steel)
    for (let j = 0; j < 3; j++)
      for (let x = -w / 2 + 1; x < w / 2; x += 2.5)
        block(u + x * 5, v - d * 2.5, 1.6 + j * 2.55, 1.45, 0.15, 1.4, 0x263d4a)
  }
  for (const [u, v] of [
    [202, 181],
    [400, 500],
    [577, 444],
    [928, 251],
    [960, 532],
    [656, 175],
  ]) {
    block(u, v, 5, 0.18, 0.18, 10, ivory)
    block(u, v, 10, 2.6, 0.8, 0.28, steel)
    for (const dx of [-4, 0, 4])
      block(u + dx, v, 10.24, 0.65, 0.54, 0.2, 0xfff6da)
  }
  block(817, 192, 1.55, 0.3, 0.3, 3.1, steel)
  block(817, 192, 3.2, 0.5, 5, 0.9, 0x202330)
  block(815.6, 192, 3.2, 0.08, 4.7, 0.23, 0xe93232)
  // 车棚对面的分隔带在两段路肩之间，沿直道接入斜道。
  const divider: Pair[] = [
    [484, 169],
    [560, 172],
    [664, 182],
    [748, 191],
    [858, 241],
  ]
  for (let i = 1; i < divider.length; i++) barrier(divider[i - 1], divider[i])
  // 一弯内侧隔离墩在灯塔后方，留出弯心和路肩。
  barrier([946, 233], [907, 300])
  const tyres: T.Matrix4[] = []
  function tyre(x: number, z: number) {
    for (const h of [0.12, 0.33])
      tyres.push(
        new T.Matrix4().makeRotationX(Math.PI / 2).setPosition(x, h, z),
      )
  }
  const bank = curve([[261, 148], [408, 160], divider[0]])
  const count = Math.ceil(bank.getLength() / 0.58)
  for (let i = 0; i <= count; i++) {
    const p = bank.getPointAt(i / count)
    tyre(p.x, p.z)
  }
  for (const [u, v] of [
    [202, 181],
    [400, 500],
    [577, 444],
    [928, 251],
    [960, 532],
  ]) {
    const p = site(u, v)
    for (let i = 0; i < 10; i++)
      tyre(p.x + Math.cos((i * Math.PI) / 5), p.y + Math.sin((i * Math.PI) / 5))
  }
  const rubber = new T.InstancedMesh(
    new T.TorusGeometry(0.21, 0.1, 6, 12),
    new T.MeshStandardMaterial({ color: 0x20242a }),
    tyres.length,
  )
  tyres.forEach((m, i) => rubber.setMatrixAt(i, m))
  scene.add(rubber)
  const mesh = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshStandardMaterial(),
    blocks.length,
  )
  blocks.forEach((m, i) => {
    mesh.setMatrixAt(i, m)
    mesh.setColorAt(i, colors[i])
  })
  scene.add(mesh)
}

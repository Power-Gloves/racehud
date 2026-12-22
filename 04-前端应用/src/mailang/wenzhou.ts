import * as T from 'three'
import { unit, X, Z } from '../tracks/wenzhou'

// 航拍可见的路肩区间，以 2048 个等弧长断面为索引。正数在行驶方向左侧。
const kerbs = [
  [169, 226, -1, 1],
  [252, 297, 1, 0.95],
  [351, 426, 1, 0.85],
  [430, 506, -1, 1],
  [584, 674, -1, 1],
  [521, 674, 1, 1.15],
  [753, 794, 1, 1.25],
  [791, 850, -1, 0.85],
  [925, 956, -1, 0.8],
  [982, 1023, 1, 0.9],
  [1180, 1299, 1, 1.45],
  [1490, 1540, -1, 0.85],
  [1647, 1718, 1, 1],
  [1699, 1762, -1, 1.55],
  [1839, 1904, -1, 0.95],
  [1934, 1960, 1, 0.8],
]
// 紧弯处按航拍量取彩色板外沿，每组为 [断面索引, 法向宽度（像素）]。
// T12 出口与 T13 入口之间有一小段草带，板端逐渐收窄。
const innerRight = [
  [1120, 0], [1136, 8], [1158, 10], [1182, 10], [1194, 7], [1211, 0],
  [1301, 0], [1314, 8], [1329, 9], [1344, 0],
  [1354, 0], [1366, 8], [1380, 10], [1390, 12], [1400, 13], [1410, 10], [1424, 0],
]
const innerLeft = [
  [1406, 0], [1423, 7], [1445, 10], [1461, 13], [1473, 10], [1491, 0],
]
export function kerbWidth(i: number, side: number) {
  const edge = side > 0 ? innerLeft : innerRight
  if (i >= edge[0][0] && i <= edge[edge.length - 1][0]) {
    for (let j = 1; j < edge.length; j++) {
      const [end, to] = edge[j]
      if (i > end) continue
      const [start, from] = edge[j - 1]
      return unit * (from + (to - from) * (i - start) / (end - start))
    }
  }
  for (const [a, b, s, w] of kerbs)
    if (s === side && i >= a && i <= b)
      return w * Math.min(1, (i - a) / 4, (b - i) / 4)
  return 0
}

export function dressWenzhou(scene: T.Scene) {
  const blue = 0x2155aa,
    yellow = 0xe0b81b,
    white = 0xf6f5e8,
    steel = 0x545e71
  type Part = [T.Matrix4, number]
  const blocks: Part[] = [],
    tires: Part[] = [],
    lights: Part[] = []
  function box(
    u: number,
    v: number,
    h: number,
    w: number,
    d: number,
    height: number,
    color: number,
    angle = 0,
  ) {
    blocks.push([
      new T.Matrix4()
        .makeRotationY(-angle)
        .scale(new T.Vector3(w * unit, height, d * unit))
        .setPosition(X(u), h, Z(v)),
      color,
    ])
  }
  function polygon(coords: number[][], h: number, color: number) {
    const shape = new T.Shape(
      coords.map(([x, y]) => new T.Vector2(X(x), -Z(y))),
    )
    const mesh = new T.Mesh(
      new T.ShapeGeometry(shape),
      new T.MeshBasicMaterial({ color }),
    )
    mesh.rotation.x = -Math.PI / 2
    mesh.position.y = h
    scene.add(mesh)
  }
  // 岔口铺装低于主线，隔离带封住不用的支路。
  for (const area of [
    [
      [476, 317],
      [511, 264],
      [540, 284],
      [590, 284],
      [616, 266],
      [626, 347],
      [547, 316],
    ],
    [
      [543, 192],
      [570, 143],
      [620, 185],
      [672, 210],
      [625, 238],
      [586, 210],
    ],
    [
      [936, 391],
      [984, 406],
      [1041, 406],
      [1078, 382],
      [1114, 451],
      [920, 453],
    ],
    [
      [621, 46],
      [875, 79],
      [763, 130],
    ],
  ])
    polygon(area, 0.05, 0x414a52)
  polygon(
    [
      [430, 118],
      [557, 98],
      [519, 191],
      [422, 177],
    ],
    0.048,
    0x148bc8,
  )
  polygon(
    [
      [580, 342],
      [643, 369],
      [748, 360],
      [713, 401],
      [580, 400],
    ],
    0.045,
    0x275db1,
  )
  for (let j = 0; j < 4; j++) {
    const u = 590 + j * 34
    polygon(
      [
        [u, 399],
        [u + 17, 399],
        [u + 32, 376],
        [u + 15, 376],
      ],
      0.052,
      yellow,
    )
  }
  polygon(
    [
      [139, 414],
      [430, 458],
      [588, 449],
      [874, 454],
      [912, 433],
      [982, 460],
      [910, 473],
      [860, 513],
      [190, 505],
    ],
    0.043,
    0x176bc0,
  )
  polygon(
    [
      [152, 431],
      [289, 460],
      [168, 461],
    ],
    0.05,
    0x7f8895,
  )
  for (let u = 209; u < 860; u += 27)
    for (const side of [-1, 1])
      box(u, 481 + side * 5, 0.067, 9, 2.4, 0.018, yellow, side * 0.68)
  // 棋盘线，双排发车格。
  for (let j = 0; j < 22; j++)
    for (let k = 0; k < 3; k++)
      box(
        585 + k * 2,
        405 + j * 2,
        0.083,
        2,
        2,
        0.018,
        (j + k) % 2 ? white : 0x19232d,
      )
  for (let i = 0; i < 12; i++)
    for (const side of [-1, 1]) {
      const u = 678 + i * 23,
        v = 427 + (u - 587) * 0.014 + side * 10
      box(u, v, 0.084, 1, 10, 0.014, white)
      for (const s of [-1, 1]) box(u + 8, v + 5 * s, 0.084, 16, 1, 0.014, white)
    }
  // 压低多边形数，三层胎墙共用轮胎截面和实例材质。
  function wall(points: number[][], layers = 3) {
    let index = 0
    for (let i = 1; i < points.length; i++) {
      const [x, z] = points[i - 1],
        dx = points[i][0] - x,
        dz = points[i][1] - z
      const n = Math.round(Math.hypot(dx, dz) / 3.65)
      for (let j = 0; j < n; j++, index++) {
        const color = Math.floor(index / 6) % 2 ? blue : yellow
        for (let k = 0; k < layers; k++)
          tires.push([
            new T.Matrix4().makeTranslation(
              X(x + (dx * j) / n),
              0.14 + k * 0.236,
              Z(z + (dz * j) / n),
            ),
            color,
          ])
      }
    }
  }
  wall([
    [175, 490],
    [145, 447],
    [44, 408],
    [42, 373],
    [105, 80],
    [140, 44],
    [1250, 24],
    [1314, 35],
    [1368, 68],
    [1382, 114],
    [1364, 165],
    [1320, 235],
    [1276, 452],
    [1243, 474],
  ])
  wall([
    [175, 248],
    [169, 312],
    [185, 351],
    [218, 377],
    [265, 391],
    [345, 394],
    [584, 395],
    [840, 403],
  ])
  wall([
    [517, 458],
    [823, 465],
  ])
  wall([
    [852, 278],
    [946, 282],
    [1018, 302],
    [1014, 389],
  ])
  wall(
    [
      [872, 203],
      [1003, 196],
      [1063, 197],
    ],
    2,
  )
  wall(
    [
      [538, 319],
      [542, 280],
      [591, 179],
    ],
    2,
  )
  wall(
    [
      [462, 246],
      [488, 192],
    ],
    2,
  )
  // 双层维修楼，开放式顶棚、立柱、窗框和黄色檐带。
  box(529, 536, 0.02, 718, 62, 0.05, 0x797e83)
  box(700, 530, 3.3, 312, 40, 6.6, 0xa9aeb1)
  box(700, 509, 4.9, 309, 2, 2, 0x243952)
  box(700, 507, 3.55, 316, 3, 0.35, yellow)
  for (let x = 548; x <= 854; x += 22) {
    box(x, 508, 4.9, 1.5, 3, 2.2, white)
    box(x + 9, 509, 1.5, 18, 3, 2.9, 0x263143)
  }
  for (let x = 310; x < 874; x += 34) box(x, 503, 3.65, 1.6, 1.6, 7.3, steel)
  box(590, 526, 7.4, 576, 54, 0.28, 0x465164)
  for (let i = 0; i < 48; i++)
    box(308 + i * 12, 526, 7.57, 0.65, 54, 0.09, 0x647285)
  for (const [x, z] of [
    [129, 29],
    [500, 28],
    [918, 19],
    [1356, 216],
    [1289, 470],
    [19, 422],
    [567, 361],
  ]) {
    box(x, z, 5, 1.45, 1.45, 10, steel)
    box(x, z, 10, 12, 3, 0.42, steel)
    for (const s of [-4, 0, 4]) box(x + s, z + 1.5, 9.94, 3, 1, 0.32, white)
  }
  for (const z of [391, 460]) box(587, z, 2.4, 3.1, 3.1, 4.8, steel)
  box(587, 425, 5, 6, 82, 1, 0x403f76)
  box(590, 425, 5.41, 1, 82, 0.14, yellow)
  box(587, 426, 4.18, 3, 21, 0.66, 0x202535)
  for (let i = -2; i <= 2; i++)
    lights.push([
      new T.Matrix4().makeTranslation(X(589), 4.18, Z(426 + i * 3.7)),
      0x9e2827,
    ])
  function batch(parts: Part[], geo: T.BufferGeometry) {
    const mesh = new T.InstancedMesh(
      geo,
      new T.MeshStandardMaterial({ roughness: 0.86 }),
      parts.length,
    )
    parts.forEach(([m, c], i) => {
      mesh.setMatrixAt(i, m)
      mesh.setColorAt(i, new T.Color(c))
    })
    scene.add(mesh)
  }
  const profile = [
    [0.16, -0.11],
    [0.27, -0.11],
    [0.31, -0.08],
    [0.31, 0.08],
    [0.27, 0.11],
    [0.16, 0.11],
    [0.16, -0.11],
  ]
  batch(
    tires,
    new T.LatheGeometry(
      profile.map(([x, y]) => new T.Vector2(x, y)),
      10,
    ),
  )
  batch(blocks, new T.BoxGeometry())
  batch(lights, new T.SphereGeometry(0.21, 10, 6))
}

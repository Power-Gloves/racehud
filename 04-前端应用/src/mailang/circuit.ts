import { wenzhou } from '../tracks/wenzhou'
import { dressWenzhou, kerbWidth } from './wenzhou'
import { maliKerb, supermali } from '../tracks/supermali'
import { dressSupermali } from './supermali'
import { extent } from '../tracks/library'
import { chiyuan, isChiyuan } from '../tracks/chiyuan'
import { dressChiyuan, shoulders } from './chiyuan'
import { buildKerbs } from './kerb'
import * as T from 'three'
import type { Track } from '../tracks/coordinates'

export const point = (x: number, z: number, h = 0) =>
  new T.Vector3((x - 2048) / 15, h, (z - 1152) / 15)

export function buildCircuit(scene: T.Scene, anisotropy: number, track: Track) {
  const { width, depth } = extent(track)
  const builtIn = track.id === 'mailang'
  const dream = track === wenzhou
  const mali = track === supermali
  const kite = isChiyuan(track)
  const road = track.sections
  let seed = 43
  function rand() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const textures: T.Texture[] = []
  function paint(
    w: number,
    h: number,
    draw: (ctx: CanvasRenderingContext2D) => void,
  ) {
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    draw(canvas.getContext('2d')!)
    const tex = new T.CanvasTexture(canvas)
    tex.colorSpace = T.SRGBColorSpace
    tex.wrapS = tex.wrapT = T.RepeatWrapping
    tex.anisotropy = Math.min(8, anisotropy)
    textures.push(tex)
    return tex
  }
  const grass = paint(512, 512, (c) => {
    c.fillStyle = kite ? '#838343' : mali || dream ? '#55743d' : '#387256'
    c.fillRect(0, 0, 512, 512)
    c.fillStyle = kite ? '#efc66915' : '#abdc8020'
    c.fillRect(0, 0, 256, 512)
    for (let i = 0; i < 76000; i++) {
      c.fillStyle = rand() > 0.5 ? '#b2dc723d' : '#0e301f47'
      c.fillRect(rand() * 512, rand() * 512, 1, rand() * 4)
    }
  })
  grass.repeat.set(builtIn ? 18 : width / 16, builtIn ? 10 : depth / 16)
  grass.rotation = 0.31
  const turf = new T.Mesh(
    new T.PlaneGeometry(width, depth),
    new T.MeshBasicMaterial({ map: grass }),
  )
  turf.rotation.x = -Math.PI / 2
  scene.add(turf)
  const asphalt = paint(512, 1024, (c) => {
    const g = c.createLinearGradient(0, 0, 512, 0)
    for (const [x, col] of [
      [0, '#242e37'],
      [0.11, '#424c55'],
      [0.35, '#313b44'],
      [0.5, '#38434c'],
      [0.65, '#313b44'],
      [0.89, '#424c55'],
      [1, '#242e37'],
    ] as const)
      g.addColorStop(x, col)
    c.fillStyle = g
    c.fillRect(0, 0, 512, 1024)
    for (let i = 0; i < 170000; i++) {
      c.fillStyle = rand() > 0.5 ? '#ffffff0b' : '#00000023'
      c.fillRect(rand() * 512, rand() * 1024, 1.2, 1.2)
    }
    for (let i = 0; i < 120; i++) {
      c.fillStyle = '#0910180a'
      c.fillRect(rand() * 512, 0, rand() * 4, 1024)
    }
  })
  const mesh = paint(128, 128, (c) => {
    c.strokeStyle = '#202c36'
    c.lineWidth = 3
    c.beginPath()
    for (let i = -128; i <= 256; i += 32) {
      c.moveTo(i, 0)
      c.lineTo(i + 128, 128)
      c.moveTo(i, 0)
      c.lineTo(i - 128, 128)
    }
    c.stroke()
  })
  function crossSections(road: Track['sections']) {
    const count = road.length
    const dots = road.map(({ x, y }) => new T.Vector3(x, 0, y))
    const length = dots.reduce(
      (sum, p, i) => sum + p.distanceTo(dots[(i + 1) % count]),
      0,
    )
    const halfWidths = road
    const at = (i: number) => dots[(i + count) % count]
    const dirs = dots.map((_, i) =>
      at(i + 1)
        .clone()
        .sub(at(i - 1))
        .normalize(),
    )
    const bend = dirs.map(
      (_, i) =>
        dirs[(i + count - 8) % count].clone().cross(dirs[(i + 8) % count]).y,
    )
    function offset(i: number, d: number, h: number) {
      const a = at(i),
        v = dirs[i % count]
      d +=
        Math.sign(d) * (halfWidths[i % count][d > 0 ? 'left' : 'right'] - 4.85)
      return new T.Vector3(a.x + v.z * d, h, a.z - v.x * d)
    }
    return { count, dots, length, dirs, bend, offset }
  }
  const { count, dots, length, dirs, bend, offset } = crossSections(road)
  // 全部带状网格沿同一条等距采样的闭合中心线生成。
  function strip(
    a: number,
    b: number,
    y: number,
    top: number,
    material: T.MeshBasicMaterial,
    repeats = 1,
    shade?: (i: number) => number,
  ) {
    const pos: number[] = [],
      uv: number[] = [],
      colors: number[] = [],
      indices: number[] = []
    for (let i = 0; i < count; i++) {
      const color = shade?.(i) ?? 0xffffff
      if (!color) continue
      const j = pos.length / 3
      for (const n of [i, i + 1]) {
        pos.push(...offset(n, a, y).toArray(), ...offset(n, b, top).toArray())
        const v = (n / count) * repeats
        uv.push(0, v, 1, v)
      }
      if (shade) {
        const rgb = new T.Color(color)
        for (let k = 0; k < 4; k++) colors.push(rgb.r, rgb.g, rgb.b)
      }
      indices.push(j, j + 2, j + 3, j, j + 3, j + 1)
    }
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    if (shade)
      geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    geo.setIndex(indices)
    material.side = T.DoubleSide
    scene.add(new T.Mesh(geo, material))
  }
  const solid = (color: number) => new T.MeshBasicMaterial({ color })
  const painted = () => new T.MeshBasicMaterial({ vertexColors: true })
  strip(
    -4.85,
    4.85,
    0.065,
    0.065,
    new T.MeshBasicMaterial({ map: asphalt }),
    Math.round(length / 19),
  )
  for (const side of [-1, 1]) {
    if (mali) {
      // 白线外的蓝红平涂与凸起的红白路肩分开，维修区出口留缺口。
      const mask = (i: number) => {
        const s = (i * length) / count
        return side < 0 && ((s > 791 && s < 801) || (s > 868 && s < 882))
      }
      strip(side * 4.65, side * 4.85, 0.076, 0.076, painted(), 1, (i) =>
        mask(i) ? 0 : 0xf5f4ea,
      )
      for (const [a, b, color] of [
        [4.85, 4.99, 0x64b6d4],
        [4.99, 5.16, 0xcb4953],
      ]) {
        strip(side * a, side * b, 0.067, 0.066, painted(), 1, (i) =>
          mask(i) || (maliKerb(i, side) > 0 && !maliKerb.inset(i, side)) ? 0 : color,
        )
      }
      continue
    }
    strip(side * 4.54, side * 4.71, 0.076, 0.076, solid(0xf1f3ee))
    if (!kite && !dream) strip(side * 4.85, side * 5.58, 0.062, 0.026, solid(0x849591))
  }
  const height = buildKerbs(
    scene,
    count,
    bend,
    offset,
    dream ? kerbWidth : mali ? maliKerb : kite ? shoulders(track) : undefined,
    dream ? 0x236dd0 : mali ? 0xcd3936 : undefined,
    dream ? 1.4 : mali ? 0.72 : undefined,
    dream ? 0xffdc42 : undefined,
  )
  if (kite) {
    dressChiyuan(scene, track)
    // 未启用的支路保留实体路肩，只将当前路线的高度返回给车辆。
    const index = chiyuan.indexOf(track)
    for (const mask of [2, 1]) {
      const other = chiyuan[index ^ mask]
      const branch =
        mask === 2
          ? index < 2
            ? 'short'
            : 'long'
          : index % 2
            ? 'extended'
            : 'normal'
      const alt = crossSections(other.sections)
      buildKerbs(
        scene,
        alt.count,
        alt.bend,
        alt.offset,
        shoulders(other, branch),
      )
    }
  }

  // 围网独立于行车路线，只沿场地外缘布置。
  const boundary = new T.Path()
  if (!builtIn) {
    const x = width / 2 - 7,
      y = depth / 2 - 7
    boundary.moveTo(-x, -y)
    boundary.lineTo(x, -y)
    boundary.lineTo(x, y)
    boundary.lineTo(-x, y)
    boundary.lineTo(-x, -y)
  } else {
    boundary.moveTo(-120, -66)
    boundary.lineTo(120, -66)
    boundary.absarc(120, -53, 13, -Math.PI / 2, 0, false)
    boundary.lineTo(133, 51)
    boundary.absarc(120, 51, 13, 0, Math.PI / 2, false)
    boundary.lineTo(-120, 64)
    boundary.absarc(-120, 51, 13, Math.PI / 2, Math.PI, false)
    boundary.lineTo(-133, -53)
    boundary.absarc(-120, -53, 13, Math.PI, Math.PI * 1.5, false)
  }
  const panelCount = Math.ceil(boundary.getLength() / 3.5)
  const edge = boundary.getSpacedPoints(panelCount)
  const poles = new T.InstancedMesh(
    new T.BoxGeometry(0.105, 2.28, 0.105),
    solid(0x253442),
    panelCount,
  )
  const foot = new T.InstancedMesh(
    new T.BoxGeometry(1, 0.48, 0.21),
    solid(0x455361),
    panelCount,
  )
  const rail = new T.InstancedMesh(
    new T.BoxGeometry(1, 0.075, 0.075),
    solid(0x253442),
    panelCount,
  )
  mesh.repeat.set(2, 1)
  const net = new T.InstancedMesh(
    new T.PlaneGeometry(1, 1.7),
    new T.MeshBasicMaterial({
      map: mesh,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      opacity: 0.7,
      forceSinglePass: true,
    }),
    panelCount,
  )
  for (let i = 0; i < panelCount; i++) {
    const a = edge[i],
      b = edge[i + 1]
    poles.setMatrixAt(i, new T.Matrix4().makeTranslation(a.x, 1.14, a.y))
    const mid = a.clone().lerp(b, 0.5)
    const transform = new T.Matrix4()
      .makeRotationY(-Math.atan2(b.y - a.y, b.x - a.x))
      .scale(new T.Vector3(a.distanceTo(b), 1, 1))
    foot.setMatrixAt(i, transform.setPosition(mid.x, 0.24, mid.y))
    net.setMatrixAt(i, transform.setPosition(mid.x, 1.33, mid.y))
    rail.setMatrixAt(i, transform.setPosition(mid.x, 2.18, mid.y))
  }
  scene.add(poles, foot, net, rail)

  if (track.id === 'mailang') {
    const start = paint(1024, 256, (c) => {
      for (let i = 0; i < 24; i++)
        for (let j = 0; j < 3; j++) {
          c.fillStyle = (i + j) % 2 ? '#fff' : '#141a20'
          c.fillRect(j * 10, (i * 256) / 24, 10, 11)
        }
      c.strokeStyle = '#f2f5ef'
      c.lineWidth = 3
      for (let i = 0; i < 10; i++) {
        const x = 90 + i * 94,
          y = i % 2 ? 40 : 160
        c.beginPath()
        c.moveTo(x + 44, y)
        c.lineTo(x, y)
        c.lineTo(x, y + 54)
        c.lineTo(x + 44, y + 54)
        c.stroke()
      }
    })
    const grid = new T.Mesh(
      new T.PlaneGeometry(54, 8.4),
      new T.MeshBasicMaterial({ map: start, transparent: true }),
    )
    grid.rotation.order = 'YXZ'
    grid.rotation.y = -0.013
    grid.rotation.x = -Math.PI / 2
    grid.position.set(-15.3, 0.086, 50.88)
    scene.add(grid)
  }
  if (mali) dressSupermali(scene, road, dirs, length)
  if (dream) dressWenzhou(scene)
  if (!builtIn && !kite && !mali && !dream) {
    const a = road[0],
      dir = dirs[0]
    const stripe = new T.Mesh(
      new T.PlaneGeometry(a.left + a.right, 0.36),
      solid(0xffffff),
    )
    stripe.rotation.order = 'YXZ'
    stripe.rotation.x = -Math.PI / 2
    stripe.rotation.y = Math.atan2(dir.x, dir.z)
    stripe.position
      .copy(offset(0, 0, 0.085))
      .add(
        new T.Vector3(dir.z, 0, -dir.x).multiplyScalar((a.left - a.right) / 2),
      )
    scene.add(stripe)
  }
  // 场外和宽阔的内场用低多边形树丛收边，避免侵入护网。
  const trees: { x: number; z: number; r: number }[] = []
  for (let i = 0; i < 2400; i++) {
    const x = builtIn ? rand() * 276 - 138 : (rand() - 0.5) * (width - 6),
      z = builtIn ? rand() * 152 - 76 : (rand() - 0.5) * (depth - 6),
      r = 1.5 + rand() * 1.9
    if (!builtIn) {
      const gap = Math.min(width / 2 - Math.abs(x), depth / 2 - Math.abs(z))
      if (dream && z > 32) continue
      if (mali && (x > 66 || z > 68)) continue
      if (gap > 17 || Math.abs(gap - 7) < r) continue
    } else if (
      Math.abs(Math.abs(x) - 133) < r ||
      Math.abs(z + 66) < r ||
      Math.abs(z - 64) < r ||
      (Math.abs(x) > 117 && Math.abs(z) > 49) ||
      (x > 52 && z > 17 && z < 54) ||
      dots.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < (8 + r) ** 2)
    )
      continue
    if (builtIn && Math.abs(x) < 128 && Math.abs(z) < 67 && rand() < 0.86)
      continue
    if (
      trees.some(
        (p) => (p.x - x) ** 2 + (p.z - z) ** 2 < (0.84 * (r + p.r)) ** 2,
      )
    )
      continue
    trees.push({ x, z, r })
  }
  const leaves = new T.InstancedMesh(
    new T.DodecahedronGeometry(1),
    new T.MeshStandardMaterial({ flatShading: true }),
    trees.length,
  )
  const shadows = new T.InstancedMesh(
    new T.CircleGeometry(1, 10),
    new T.MeshBasicMaterial({
      transparent: true,
      opacity: 0.32,
      color: 0x0c2826,
    }),
    trees.length,
  )
  trees.forEach(({ x, z, r }, i) => {
    leaves.setMatrixAt(
      i,
      new T.Matrix4()
        .makeRotationY(rand() * 6)
        .scale(new T.Vector3(r, r * 1.27, r))
        .setPosition(x, r, z),
    )
    leaves.setColorAt(
      i,
      new T.Color([0x1c5242, 0x29654a, 0x204f46, 0x407e53][i % 4]),
    )
    shadows.setMatrixAt(
      i,
      new T.Matrix4()
        .makeRotationX(-Math.PI / 2)
        .scale(new T.Vector3(r * 1.15, r, 1))
        .setPosition(x + 0.42 * r, 0.015, z - 0.32 * r),
    )
  })
  scene.add(leaves, shadows)
  return { height, grass, asphalt, dispose: () => textures.forEach((t) => t.dispose()) }
}

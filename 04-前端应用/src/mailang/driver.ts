import * as T from 'three'
import type { Look } from './Appearance'

export function supportsDriver(key: string) {
  return ['', 'mc-kr2', 'mc-rental', 'mod', '401TS', 'TDX', 'Rookie'].includes(key)
}
export function createDriver() {
  const root = new T.Group(),
    head = new T.Group()
  const suit = new T.MeshStandardMaterial({ roughness: 0.75 })
  const shell = new T.MeshPhysicalMaterial({ roughness: 0.24, clearcoat: 0.7 })
  const black = new T.MeshStandardMaterial({ color: 0x181b24, roughness: 0.62 })
  const silver = new T.MeshStandardMaterial({ color: 0xdbe4ee })
  const glass = new T.MeshPhysicalMaterial({
    color: 0x162b42,
    metalness: 0.55,
    roughness: 0.14,
    clearcoat: 1,
  })
  const sphere = new T.SphereGeometry(1, 24, 16)
  function oval(
    parent: T.Group,
    m: T.Material,
    x: number,
    y: number,
    z: number,
    a: number,
    b: number,
    c: number,
  ) {
    const o = new T.Mesh(sphere, m)
    o.position.set(x, y, z)
    o.scale.set(a, b, c)
    parent.add(o)
    return o
  }
  function limb(m: T.Material, a: number[], b: number[], r: number) {
    const start = new T.Vector3(...a),
      end = new T.Vector3(...b)
    const o = new T.Mesh(
      new T.CapsuleGeometry(r, start.distanceTo(end), 5, 12),
      m,
    )
    o.position.lerpVectors(start, end, 0.5)
    o.quaternion.setFromUnitVectors(
      new T.Vector3(0, 1, 0),
      end.sub(start).normalize(),
    )
    root.add(o)
    return o
  }
  oval(root, suit, 0, 0.34, 0.16, 0.194, 0.249, 0.136).rotation.x = 0.26
  oval(root, black, 0, 0.19, 0.09, 0.17, 0.11, 0.158)
  oval(root, black, 0, 0.552, 0.19, 0.113, 0.07, 0.117)
  for (const s of [-1, 1]) {
    limb(suit, [s * 0.085, 0.18, 0.05], [s * 0.143, 0.315, -0.27], 0.078)
    limb(black, [s * 0.143, 0.31, -0.27], [s * 0.18, 0.155, -0.54], 0.057)
    oval(root, black, s * 0.18, 0.16, -0.59, 0.057, 0.074, 0.103)
    limb(suit, [s * 0.148, 0.493, 0.18], [s * 0.232, 0.36, 0.04], 0.064)
    limb(suit, [s * 0.232, 0.36, 0.04], [s * 0.146, 0.466, -0.105], 0.051)
    limb(silver, [s * 0.17, 0.439, -0.066], [s * 0.161, 0.451, -0.08], 0.052)
    oval(root, black, s * 0.137, 0.47, -0.122, 0.054, 0.058, 0.052)
    limb(silver, [s * 0.11, 0.5, 0.235], [s * 0.19, 0.475, 0.213], 0.028)
    limb(black, [s * 0.118, 0.49, 0.255], [s * 0.085, 0.26, 0.278], 0.027)
  }
  head.position.set(0, 0.7, 0.17)
  root.add(head)
  oval(head, shell, 0, 0, 0, 0.151, 0.163, 0.17)
  oval(head, shell, 0, -0.067, -0.058, 0.145, 0.094, 0.147)

  oval(head, black, 0, -0.085, -0.198, 0.053, 0.014, 0.01)
  // 盔顶双条纹沿外壳弧面铺设
  for (const side of [-1, 1]) {
    const pts = Array.from({ length: 32 }, (_, i) => {
      const a = -1.04 + (i * 3.28) / 31
      return new T.Vector3(
        side * 0.034,
        0.158 * Math.cos(a),
        0.165 * Math.sin(a),
      )
    })
    head.add(
      new T.Mesh(
        new T.TubeGeometry(new T.CatmullRomCurve3(pts), 32, 0.008, 8, false),
        black,
      ),
    )
  }
  oval(head, black, 0, 0.002, -0.062, 0.157, 0.086, 0.135)
  oval(head, glass, 0, 0.005, -0.069, 0.155, 0.073, 0.136)
  for (const s of [-1, 1])
    oval(head, silver, s * 0.151, 0, -0.041, 0.009, 0.021, 0.021)
  root.traverse((o) => {
    o.castShadow = true
  })
  return {
    root,
    update(look: Look, steer: number, lat: number, long: number, key: string) {
      root.visible = look.driver && supportsDriver(key)
      suit.color.set(look.suit)
      shell.color.set(look.helmet)
      root.position.set(
        key === 'mod' || key === 'mc-kr2' ? -0.028 : 0,
        key === 'mod' ? -0.03 : key ? 0 : 0.17,
        key === 'mc-rental' ? 0.095 : key === 'mod' || key === 'mc-kr2' ? 0.055 : 0,
      )
      root.rotation.x = long * 0.023
      head.rotation.set(-0.055 + long * 0.065, steer * 1.4, lat * 0.085, 'YXZ')
    },
  }
}

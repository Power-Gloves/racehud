import * as T from 'three'
import type { Look } from './Appearance'

export const factoryPaint: Record<string, string> = {
  'mc-kr2': '#ffffff',
  'mc-rental': '#20645f',
}

export function sportDriver(look: Look) {
  return look.driver && (look.driverStyle
    ? look.driverStyle === 'sport'
    : !!factoryPaint[look.model ?? ''])
}

// Only the three steering poses are baked into the GLB. Interpolate from
// neutral on every seek, independent of the playback direction and frame rate.
function steeringPart(mesh: T.Object3D) {
  const poses = (mesh.userData.poses as number[][]).map((a) => ({
    p: new T.Vector3().fromArray(a),
    q: new T.Quaternion().fromArray(a, 3).normalize(),
  }))
  return (angle: number) => {
    const end = poses[angle < 0 ? 0 : 2]
    const mix = Math.min(1, Math.abs(angle) / (angle < 0 ? 0.139 : 0.164))
    mesh.position.lerpVectors(poses[1].p, end.p, mix)
    mesh.quaternion.slerpQuaternions(poses[1].q, end.q, mix)
  }
}

// _paint is the weight of the replaceable colour. Keep seams, trim and hardware.
function vertexPaint(root: T.Object3D) {
  const parts: ((c: T.Color | null) => void)[] = []
  root.traverse((o) => {
    if (!(o instanceof T.Mesh)) return
    const { color, _paint: mask } = o.geometry.attributes
    if (!mask) return
    const original = color.array.slice()
    parts.push((c) => {
      if (!c) {
        color.array.set(original)
        color.needsUpdate = true
        return
      }
      for (let i = 0; i < mask.count; i++) {
        const w = mask.getX(i)
        if (w) color.setXYZ(i, c.r * w, c.g * w, c.b * w)
      }
      color.needsUpdate = true
    })
  })
  let last = ''
  return (hex: string) => {
    if (last === hex) return
    last = hex
    const c = hex ? new T.Color(hex) : null
    for (const apply of parts) apply(c)
  }
}

// Keep the original texture intact, including its graphics and markings.
// A uniform changes just the pale paint without copying a 2K bitmap on each edit.
function livery(mesh: T.Mesh) {
  const material = mesh.material as T.MeshStandardMaterial
  const tint = new T.Color(0xffffff)
  material.onBeforeCompile = (shader) => {
    shader.uniforms.panelTint = { value: tint }
    shader.fragmentShader = 'uniform vec3 panelTint;\n' + shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
       float white = min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
       diffuseColor.rgb *= mix(vec3(1.0), panelTint, smoothstep(0.17, 0.68, white));`,
    )
  }
  return (hex: string) => tint.set(hex)
}

export function clubKart(root: T.Group, key: string) {
  const wheel = root.getObjectByName('Steering')!
  const parts = root.children.filter(o => o !== wheel && o.userData.poses)
  for (const part of parts) {
    wheel.add(part)
    part.position.set(0, 0, 0)
  }
  const axis = new T.Vector3(0, 1, 1).normalize()
  const steer = wheel.userData.poses
    ? steeringPart(wheel)
    : (angle: number) => wheel.quaternion.setFromAxisAngle(axis, T.MathUtils.clamp(angle * 2.77, -0.385, 0.454))
  const paint = key === 'mc-kr2'
    ? livery(root.getObjectByName('Bodywork') as T.Mesh)
    : vertexPaint(root)
  return (look: Look, angle: number) => {
    steer(angle)
    paint(look.bodyPaint ?? factoryPaint[key])
  }
}

export function clubDriver(root: T.Group) {
  const arms: ReturnType<typeof steeringPart>[] = []
  root.traverse((o) => {
    if (o instanceof T.Mesh) o.castShadow = true
    if (o.userData.poses) arms.push(steeringPart(o))
  })
  const shell = root.getObjectByName('Shell') as T.Mesh
  const visor = root.getObjectByName('Visor')!
  const fittings = root.getObjectByName('Fittings')!
  shell.add(visor, fittings)
  visor.position.set(0, 0, 0)
  fittings.position.set(0, 0, 0)
  const helmet = livery(shell)
  const suit = vertexPaint(root)
  return (look: Look, angle: number, lat: number, long: number, key: string) => {
    for (const move of arms) move(angle)
    shell.rotation.set(long * 0.055, angle * 0.95, lat * 0.07, 'YXZ')
    helmet(look.originalSuit !== false ? '#ffffff' : look.helmet)
    suit(look.originalSuit !== false ? '' : look.suit)
    // Local origin is the KR2 floor. Other seats are aligned by the grip centre.
    if (key === 'mc-kr2' || key === 'mc-rental') {
      root.scale.setScalar(1)
      if (key === 'mc-rental') root.position.set(0.03, 0.0135, 0.0965)
      else root.position.set(0, 0, 0)
    } else {
      root.scale.setScalar(0.89)
      if (key === 'mod') root.position.set(0, -0.035, 0.05)
      else root.position.set(0.035, key ? 0 : 0.17, 0)
    }
  }
}

import { dynamics, spin, type Wheels } from './motion'
import { createDriver } from './driver'
import { lighting, lens } from './lighting'
import { wheelPose } from './kerb'
import { showroom } from './showroom'
import { createTrail } from './trail'
import type { Look } from './Appearance'
import * as T from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { pixel } from './model'
import { buildCircuit, point } from './circuit'
import { buildPath } from './path'
import type { Sample } from '../types'

export type Mode = '全景' | '俯视' | '跟车'
const position = (s: Sample, h = 0.16) => {
  const [x, y] = pixel(s)
  return point(x, y, h)
}
export function createTrack(host: HTMLDivElement, status: (s: string) => void) {
  const renderer = new T.WebGLRenderer({ antialias: true })
  host.appendChild(renderer.domElement)
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(36, 1, 0.2, 1500)
  scene.background = new T.Color(0x202023)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.maxPolarAngle = 1.48
  controls.minDistance = 3
  controls.maxDistance = 510
  controls.zoomToCursor = true
  const marker = document.createElement('span')
  marker.style.cssText =
    'position:absolute;pointer-events:none;transform:translate(-50%,-100%);padding:3px 8px;border-radius:7px;background:#076ddd;color:white;font:600 11px system-ui;box-shadow:0 2px 6px #0005;white-space:nowrap'
  marker.hidden = true
  host.append(marker)
  let settings: Look | undefined
  let dead = false
  const render = () => {
    if (dead) return
    // 远景提高深度精度，防止草坪和边线闪烁。
    camera.near = Math.max(0.15, camera.position.y * 0.15)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    const m = camera.position.distanceTo(vehicle.position)
    lights.distance(vehicle.visible ? m : Infinity)
    const far = m > 70
    if (lab.current) lab.current.visible = !far
    kart.visible = !lab.current || far
    driverMount.visible = !far
    const ndc = vehicle.position.clone().project(camera)
    marker.hidden = !(
      vehicle.visible &&
      settings?.marker &&
      far &&
      Math.abs(ndc.z) < 1 &&
      Math.abs(ndc.x) < 1 &&
      Math.abs(ndc.y) < 1
    )
    if (!marker.hidden) {
      marker.style.left = 50 + 50 * ndc.x + '%'
      marker.style.top = 'calc(' + (50 - 50 * ndc.y) + '% - 12px)'
    }
    const focus = -vehicle.position
      .clone()
      .applyMatrix4(camera.matrixWorldInverse).z
    if (settings?.dof && vehicle.visible && m < 25 && focus > 0)
      blur.render(scene, camera, focus)
    else renderer.render(scene, camera)
  }
  const circuit = buildCircuit(scene, renderer.capabilities.getMaxAnisotropy())
  const lights = lighting(renderer, scene, circuit.height),
    blur = lens(renderer)
  const cube = new T.BoxGeometry()
  const mats = new Map<number, T.Material>()
  const kart = new T.Group()
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
    parent: T.Object3D = scene,
    lit = false,
  ) {
    if (!mats.has(color))
      mats.set(
        color,
        lit
          ? new T.MeshBasicMaterial({ color })
          : new T.MeshStandardMaterial({ color }),
      )
    const m = new T.Mesh(cube, mats.get(color))
    m.position.set(x, y, z)
    m.scale.set(w, h, d)
    parent.add(m)
    return m
  }
  box(0, -1.14, 0, 284, 2, 161, 0x222a33)
  for (const z of [1789, 2010])
    box(-42.5, 2.55, (z - 1152) / 15, 0.42, 5.1, 0.42, 0xeeeeee)
  box(-42.5, 5.1, 49.8, 0.65, 1.15, 15, 0xd14a26)
  box(-42.5, 5.73, 49.8, 0.73, 0.1, 15, 0xfff4df, scene, true)
  for (const [u, v, w, d, h] of [
    [3175, 1604, 375, 177, 4.6],
    [3200, 1745, 550, 163, 3.5],
    [3020, 1765, 124, 89, 3.9],
  ]) {
    const { x, z } = point(u, v)
    box(x, h / 2, z, w / 15, h, d / 15, 0xa9b4bf)
    box(x, h, z, w / 15 + 0.6, 0.3, d / 15 + 0.6, 0x364553)
    for (let dx = -w / 30 + 1; dx < w / 30; dx += 2.2)
      box(x + dx, 1.7, z + d / 30, 1.8, 2.7, 0.1, 0x181c21)
  }
  box(80, 0.015, 42, 42, 0.04, 18, 0x52606b)
  box(77, 3.46, 46, 37, 0.22, 0.26, 0xff7133)
  // 车轮外沿原宽 1.46 m，按航拍估算固定为 1.32 m。
  kart.position.y = -0.095
  kart.scale.setScalar(1.32 / 1.46)
  const vehicle = new T.Group()
  const driver = createDriver(),
    driverMount = new T.Group()
  driverMount.position.y = -0.095
  driverMount.add(driver.root)
  vehicle.add(kart, driverMount)
  scene.add(vehicle)
  let refreshVehicle: (() => void) | undefined
  const lab = showroom(
    vehicle,
    kart,
    () => {
      refreshVehicle?.()
      render()
    },
    status,
  )
  const rental = new T.Group(),
    race = new T.Group()
  kart.add(rental, race)
  box(0, 0.21, 0, 1.13, 0.26, 1.8, 0xfe642c, rental)
  box(0, 0.36, -0.74, 1.22, 0.21, 0.3, 0xff873c, rental, true)
  box(0, 0.19, 0, 0.62, 0.16, 1.65, 0x203038, race)
  box(0, 0.29, -0.64, 0.34, 0.26, 0.66, 0x08ccbb, race).rotation.x = -0.27
  box(0, 0.21, -0.94, 1.16, 0.23, 0.2, 0x08ccbb, race)
  box(0, 0.33, -0.94, 0.69, 0.035, 0.19, 0xf4ffff, race)
  box(0, 0.22, 0.61, 1.22, 0.08, 0.09, 0x828f99, race)
  box(0.32, 0.46, 0.59, 0.37, 0.4, 0.36, 0x414c5c, race)
  for (let i = 0; i < 5; i++)
    box(0.32, 0.67, 0.46 + i * 0.065, 0.35, 0.04, 0.025, 0xb5bfc4, race)
  box(-0.21, 0.41, 0.72, 0.61, 0.14, 0.15, 0x727b88, race)
  box(0, 0.27, 0.89, 1.21, 0.11, 0.075, 0x151923, race)
  for (const side of [-1, 1]) {
    box(side * 0.69, 0.24, 0, 0.08, 0.19, 1.85, 0x151923, rental)
    box(side * 0.69, 0.35, 0, 0.08, 0.04, 1.76, 0xff873c, rental)
    box(side * 0.49, 0.28, 0, 0.33, 0.3, 0.71, 0x08ccbb, race)
    box(side * 0.49, 0.44, 0.02, 0.33, 0.03, 0.18, 0xf4ffff, race).rotation.y =
      0.3 * side
    box(side * 0.4, 0.23, -0.56, 0.35, 0.06, 0.08, 0x828f99, race)
  }
  box(0, 0.32, 0.2, 0.45, 0.25, 0.38, 0x151923, kart)
  const basic: Wheels = []
  for (const x of [-0.6, 0.6])
    for (const z of [-0.59, 0.59]) {
      const wheel = new T.Mesh(
        new T.CylinderGeometry(0.23, 0.23, 0.26, 12),
        mats.get(0x151923),
      )
      wheel.rotation.z = Math.PI / 2
      const pivot = new T.Group()
      pivot.position.set(x, 0.23, z)
      pivot.add(wheel)
      const hub = new T.Mesh(
        new T.CylinderGeometry(0.108, 0.108, 0.27, 18),
        new T.MeshStandardMaterial({ color: 0x88939c, metalness: 0.75 }),
      )
      hub.rotation.z = Math.PI / 2
      pivot.add(hub)
      box(Math.sign(x) * 0.137, 0.06, 0, 0.007, 0.068, 0.025, 0x151923, pivot)
      kart.add(pivot)
      basic.push({
        pivot,
        front: z < 0,
        r: 0.23 * kart.scale.x,
        center: pivot.position.clone().multiplyScalar(kart.scale.x),
      })
    }
  for (const side of [-1, 1]) {
    box(side * 0.56, 0.33, 0.01, 0.24, 0.28, 0.75, 0xff873c, rental)
    box(side * 0.58, 0.39, 0.01, 0.25, 0.07, 0.71, 0x151923, rental)
  }
  box(0, 0.26, 0.95, 1.4, 0.16, 0.12, 0x151923, rental)
  box(0, 0.27, -0.96, 1.39, 0.16, 0.12, 0x151923, rental)
  box(0, 0.41, 0.81, 0.68, 0.21, 0.11, 0xff3122, kart, true)
  kart.traverse((o) => {
    o.castShadow = true
  })
  const { line: trail, update: updateTrail } = createTrail(circuit.height)
  scene.add(trail)
  let previousYaw = 0
  let mode: Mode = '全景',
    last: T.Vector3 | undefined
  function view(next: Mode) {
    mode = next
    last = undefined
    const top = mode === '俯视'
    const distance =
      Math.max((top ? 145 : 166) / camera.aspect, 82) / Math.tan(Math.PI / 10)
    camera.position.set(
      0,
      top ? distance : distance * 0.75,
      top ? 0.001 : distance * 0.66,
    )
    controls.target.set(0, 0, top ? 0 : 11)
    controls.enableRotate = !top
    controls.zoomToCursor = mode !== '跟车'
    controls.update()
    render()
  }
  const resize = new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = host
    if (!w || !h) return
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    renderer.setSize(w, h)
    trail.material.uniforms.viewport.value.set(w, h)
    if (mode !== '跟车') view(mode)
    render()
  })
  resize.observe(host)
  controls.addEventListener('change', () => {
    if (mode !== '跟车' || manual) render()
  })
  let manual = false
  controls.addEventListener('start', () => {
    manual = true
  })
  controls.addEventListener('end', () => {
    manual = false
  })
  let cached:
    | {
        shift?: { x: number; y: number }
        samples: Sample[]
        mode: Look['smoothing']
        at: ReturnType<typeof buildPath>
      }
    | undefined
  function frame(
    samples: Sample[],
    time: number,
    look: Look,
    shift?: { x: number; y: number },
  ) {
    if (!samples.length) return
    if (settings?.closeUp !== look.closeUp) last = undefined
    settings = look
    if (
      cached?.samples !== samples ||
      cached.mode !== look.smoothing ||
      cached.shift !== shift
    ) {
      cached = {
        shift,
        samples,
        mode: look.smoothing,
        at: buildPath(
          samples.map((s) => ({
            t: s.t,
            p: position(s).sub(new T.Vector3(shift?.x ?? 0, 0, shift?.y ?? 0)),
          })),
          look.smoothing,
        ),
      }
    }
    const { at } = cached
    const p = at(time),
      direction = at(time + 200)
        .sub(at(time - 200))
        .normalize()
    if (mode === '跟车') {
      const forward = at(time + 550)
        .sub(at(time - 550))
        .normalize()
      const yaw = Math.atan2(forward.x, forward.z)
      if (!last) {
        camera.position
          .copy(p)
          .addScaledVector(forward, look.closeUp ? -4.4 : -14)
        camera.position.y = look.closeUp ? 1.95 : 9
        controls.target.copy(p)
      } else {
        const delta = p.clone().sub(last)
        const relative = camera.position.clone().sub(controls.target)
        relative.applyAxisAngle(new T.Vector3(0, 1, 0), yaw - previousYaw)
        controls.target.add(delta)
        camera.position.copy(controls.target).add(relative)
      }
      previousYaw = yaw
      last = p
      controls.update()
    }
    vehicle.visible = !!samples.length
    vehicle.position.copy(p)
    const { lift, pitch, roll } = wheelPose(p, direction, circuit.height)
    vehicle.position.y += lift
    const motion = dynamics(samples, time, at)
    vehicle.rotation.set(
      pitch + motion.long * 0.008,
      Math.atan2(-direction.x, -direction.z),
      roll + motion.lat * 0.007,
      'YXZ',
    )
    rental.visible = look.kart === '娱乐车'
    race.visible = !rental.visible
    marker.textContent = '▾ ' + motion.speed.toFixed(0) + ' km/h'
    refreshVehicle = () => {
      const wheels = lab.wheels ?? basic
      spin(wheels, motion.distance, motion.steer)
      if (lab.current) spin(basic, motion.distance, motion.steer)
      driver.update(look, motion.steer, motion.lat, motion.long, lab.key)
      lights.update(vehicle.position, vehicle.rotation.y, wheels)
      updateTrail(at, time, samples[0].t, look, lab.rear)
    }
    refreshVehicle()
    render()
  }
  vehicle.visible = trail.visible = false
  view('全景')
  return {
    select: lab.select,
    view,
    frame,
    dispose() {
      dead = true
      lab.dispose()
      resize.disconnect()
      controls.dispose()
      scene.traverse((o) => {
        if (o instanceof T.Mesh) {
          if (o instanceof T.InstancedMesh) o.dispose()
          o.geometry.dispose()
          o.material.dispose()
        }
      })
      circuit.dispose()
      marker.remove()
      lights.dispose()
      blur.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}

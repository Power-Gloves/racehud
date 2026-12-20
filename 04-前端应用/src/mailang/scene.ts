import { overviewBounds, overviewPose } from './overview'
import type { CameraPose } from './movieCamera'
import { smartShot } from './smartShot'
import { extent } from '../tracks/library'
import { dynamics, spin, type Wheels } from './motion'
import { createDriver } from './driver'
import { lighting, lens, movieLighting } from './lighting'
import { wheelPose } from './kerb'
import { showroom } from './showroom'
import { createTrail } from './trail'
import type { Look } from './Appearance'
import * as T from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { Track } from '../tracks/coordinates'
import { buildCircuit, point } from './circuit'
import type { ReplayPath } from './replay'
import type { Sample } from '../types'

export type Mode = '全景' | '俯视' | '跟车'
export function createTrack(
  host: HTMLDivElement,
  status: (s: string) => void,
  track: Track,
  compare = false,
) {
  const { width, depth } = extent(track)
  const span = Math.max(width, depth)
  const renderer = new T.WebGLRenderer({ antialias: !compare })
  host.appendChild(renderer.domElement)
  renderer.setPixelRatio(Math.min(devicePixelRatio, compare ? 1.25 : 2))
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(36, 1, 0.2, Math.max(1500, span * 12))
  scene.background = new T.Color(0x202023)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.maxPolarAngle = 1.48
  controls.minDistance = 3
  controls.maxDistance = Math.max(510, span * 8)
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
    const used: { x: number; y: number }[] = []
    for (const car of actors) {
      const far = camera.position.distanceTo(car.vehicle.position) > 70
      if (car.lab.current) car.lab.current.visible = !far
      car.kart.visible = !car.lab.current || far
      car.driverMount.visible = !far
      const tag = car.label
      if (!compare || !car.vehicle.visible || !settings?.marker) {
        tag.hidden = true
        continue
      }
      const q = car.vehicle.position.clone()
      q.y += 1.05
      q.project(camera)
      tag.hidden = Math.abs(q.x) > 1 || Math.abs(q.y) > 1 || Math.abs(q.z) > 1
      const x = ((q.x + 1) * host.clientWidth) / 2
      let y = ((1 - q.y) * host.clientHeight) / 2 - 9
      while (used.some((u) => Math.abs(x - u.x) < 87 && Math.abs(y - u.y) < 26))
        y -= 29
      used.push({ x, y })
      tag.style.left = x + 'px'
      tag.style.top = y + 'px'
    }
    const ndc = vehicle.position.clone().project(camera)
    marker.hidden = !(
      !compare &&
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
  const circuit = buildCircuit(
    scene,
    renderer.capabilities.getMaxAnisotropy(),
    track,
  )
  const lights = lighting(renderer, scene, circuit.height),
    blur = lens(renderer)
  const cube = new T.BoxGeometry()
  let mats = new Map<number, T.Material>()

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
  box(0, -1.14, 0, width, 2, depth, 0x222a33)
  if (track.id === 'mailang') {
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
  }
  const scenery: T.Mesh[] = []
  scene.traverse(o => {
    if (o instanceof T.Mesh && !(o.material instanceof T.ShadowMaterial)) scenery.push(o)
  })
  function actor(color?: number) {
    mats = new Map()
    const kart = new T.Group()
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
    box(0, 0.21, 0, 1.13, 0.26, 1.8, color ?? 0xfe642c, rental)
    box(0, 0.36, -0.74, 1.22, 0.21, 0.3, color ?? 0xff873c, rental, true)
    box(0, 0.19, 0, 0.62, 0.16, 1.65, 0x203038, race)
    box(0, 0.29, -0.64, 0.34, 0.26, 0.66, color ?? 0x08ccbb, race).rotation.x =
      -0.27
    box(0, 0.21, -0.94, 1.16, 0.23, 0.2, color ?? 0x08ccbb, race)
    box(0, 0.33, -0.94, 0.69, 0.035, 0.19, 0xf4ffff, race)
    box(0, 0.22, 0.61, 1.22, 0.08, 0.09, 0x828f99, race)
    box(0.32, 0.46, 0.59, 0.37, 0.4, 0.36, 0x414c5c, race)
    for (let i = 0; i < 5; i++)
      box(0.32, 0.67, 0.46 + i * 0.065, 0.35, 0.04, 0.025, 0xb5bfc4, race)
    box(-0.21, 0.41, 0.72, 0.61, 0.14, 0.15, 0x727b88, race)
    box(0, 0.27, 0.89, 1.21, 0.11, 0.075, 0x151923, race)
    for (const side of [-1, 1]) {
      box(side * 0.69, 0.24, 0, 0.08, 0.19, 1.85, 0x151923, rental)
      box(side * 0.69, 0.35, 0, 0.08, 0.04, 1.76, color ?? 0xff873c, rental)
      box(side * 0.49, 0.28, 0, 0.33, 0.3, 0.71, color ?? 0x08ccbb, race)
      box(
        side * 0.49,
        0.44,
        0.02,
        0.33,
        0.03,
        0.18,
        0xf4ffff,
        race,
      ).rotation.y = 0.3 * side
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
      box(side * 0.56, 0.33, 0.01, 0.24, 0.28, 0.75, color ?? 0xff873c, rental)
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

    vehicle.visible = trail.visible = false
    let forward = new T.Vector3()
    let tint: number | undefined
    const label = document.createElement('span')
    label.className = 'duel-tag'
    label.hidden = true
    host.append(label)
    const ground = new T.Mesh(
      new T.CircleGeometry(1, 24),
      new T.MeshBasicMaterial({
        color: 0x03050a,
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
      }),
    )
    ground.rotation.x = -Math.PI / 2
    ground.scale.set(0.79, 1.1, 1)
    ground.visible = false
    scene.add(ground)
    function pose(
      samples: Sample[],
      time: number,
      look: Look,
      path: ReplayPath,
      primary: boolean,
    ) {
      const current = path(time)
      if (!current) {
        refreshVehicle = undefined
        vehicle.visible = trail.visible = ground.visible = false
        return
      }
      const { at, start } = current,
        p = at(time),
        direction = at(time + 200)
          .sub(at(time - 200))
          .normalize()
      forward
        .copy(at(time + 550))
        .sub(at(time - 550))
        .normalize()
      ground.visible = !primary
      ground.position.set(p.x, 0.095 + circuit.height(p.x, p.z), p.z)
      ground.rotation.order = 'YXZ'
      ground.rotation.y = Math.atan2(direction.x, direction.z)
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
      if (primary) marker.textContent = '▾ ' + motion.speed.toFixed(0) + ' km/h'
      refreshVehicle = () => {
        const wheels = lab.wheels ?? basic
        spin(wheels, motion.distance, motion.steer)
        if (lab.current) spin(basic, motion.distance, motion.steer)
        driver.update(look, motion.steer, motion.lat, motion.long, lab.key)
        if (primary) lights.update(vehicle.position, vehicle.rotation.y, wheels)
        updateTrail(at, time, start, look, lab.rear)
      }
      refreshVehicle()

      return motion
    }
    const originals = new WeakMap<
      T.Material,
      { opacity: number; transparent: boolean; depthWrite: boolean }
    >()
    function opacity(alpha: number) {
      if (tint === alpha) return
      tint = alpha
      vehicle.traverse((o) => {
        if (!(o instanceof T.Mesh)) return
        for (const mat of [o.material].flat()) {
          if (!originals.has(mat))
            originals.set(mat, {
              opacity: mat.opacity,
              transparent: mat.transparent,
              depthWrite: mat.depthWrite,
            })
          const base = originals.get(mat)!
          const wasTransparent = mat.transparent
          if (alpha === 1) Object.assign(mat, base)
          else
            Object.assign(mat, {
              transparent: true,
              opacity: base.opacity * alpha,
              depthWrite: false,
            })
          if (wasTransparent !== mat.transparent) mat.needsUpdate = true
        }
      })
    }
    return {
      lab,
      ground,
      vehicle,
      kart,
      trail,
      driverMount,
      forward,
      pose,
      opacity,
      label,
      hide: () => {
        vehicle.visible = trail.visible = ground.visible = false
      },
      resetTint: () => {
        tint = undefined
      },
    }
  }
  const primary = actor(compare ? 0x2284ff : undefined)
  const { vehicle, lab } = primary
  const actors = [primary]
  if (compare) actors.push(actor(0xff802a))
  let cameraTarget = 0

  let previousYaw = 0
  let mode: Mode = '全景',
    last: T.Vector3 | undefined
  const bounds = overviewBounds(track)
  function view(next: Mode) {
    mode = next
    last = undefined
    const top = mode === '俯视'
    const { x, z, distance, sin, cos } = overviewPose(
      bounds, camera.aspect, camera.fov, top, filming ? Infinity : host.clientHeight,
    )
    camera.position.set(x, distance * sin, z + distance * cos)
    controls.target.set(x, 0, z)
    controls.enableRotate = !top
    controls.zoomToCursor = mode !== '跟车'
    controls.update()
    render()
  }
  let filming = false
  const resize = new ResizeObserver(() => {
    if (filming) return
    const { clientWidth: w, clientHeight: h } = host
    if (!w || !h) return
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    renderer.setSize(w, h)
    for (const car of actors)
      car.trail.material.uniforms.viewport.value.set(w, h)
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
  function frame(
    samples: Sample[],
    time: number,
    look: Look,
    path: ReplayPath,
  ) {
    primary.pose(samples, time, look, path, true)
    if (settings?.closeUp !== look.closeUp) last = undefined
    settings = look
    follow(look)
    render()
  }
  function follow(look: Look, frames?: { path: ReplayPath; time: number }[]) {
    if (mode !== '跟车') return
    const active = actors.filter((c) => c.vehicle.visible)
    if (!active.length) {
      last = undefined
      return
    }
    const target = actors[cameraTarget]?.vehicle.visible
      ? actors[cameraTarget]
      : active[0]
    const p = target.vehicle.position.clone(),
      forward = target.forward.clone()
    const smart = cameraTarget === -1 && active.length > 1
    let ideal = 0
    if (smart) {
      const bounds = new T.Box3().setFromPoints(
        active.map((c) => c.vehicle.position),
      )
      bounds.getCenter(p)
      const radius = bounds.getSize(new T.Vector3()).length() / 2
      const focus = frames?.[actors.indexOf(target)]
      const segment = focus?.path(focus.time)
      if (segment && focus) {
        const shot = smartShot(segment, focus.time, radius, camera.aspect)
        if (shot.heading.lengthSq()) forward.copy(shot.heading)
        p.addScaledVector(forward, shot.lead)
        ideal = shot.distance
      }
    }
    const yaw = Math.atan2(forward.x, forward.z)
    if (!last) {
      camera.position
        .copy(p)
        .addScaledVector(forward, look.closeUp && !smart ? -4.4 : -14)
      camera.position.y = look.closeUp && !smart ? 1.95 : 9
      controls.target.copy(p)
    } else {
      const relative = camera.position.clone().sub(controls.target)
      relative.applyAxisAngle(new T.Vector3(0, 1, 0), yaw - previousYaw)
      controls.target.add(p.clone().sub(last))
      camera.position.copy(controls.target).add(relative)
    }
    if (smart && ideal && !manual) {
      const offset = camera.position.clone().sub(controls.target)
      controls.target.copy(p)
      camera.position.copy(p).add(offset.setLength(ideal))
    }
    previousYaw = yaw
    last = p
    controls.update()
  }
  let ghostOn = false
  function ghostOpacity(position: T.Vector3) {
    if (!ghostOn) return 1
    const gap = position.distanceTo(vehicle.position)
    return 0.46 + 0.54 * T.MathUtils.smoothstep(gap, 1.15, 2.3)
  }
  function multi(
    frames: {
      samples: Sample[]
      time: number
      path: ReplayPath
      look: Look
      name: string
    }[],
    target: number,
    ghost: boolean,
    pose?: CameraPose,
  ) {
    if (cameraTarget !== target) {
      last = undefined
      cameraTarget = target
    }
    while (actors.length < frames.length) {
      const car = actor(new T.Color(frames[actors.length].look.color).getHex())
      car.trail.material.uniforms.viewport.value.set(
        host.clientWidth,
        host.clientHeight,
      )
      actors.push(car)
    }
    ghostOn = ghost
    settings = frames[0].look
    actors.forEach((car, i) => {
      const f = frames[i]
      if (!f) {
        car.hide()
        return
      }
      const m = car.pose(f.samples, f.time, f.look, f.path, i === 0)
      car.label.textContent =
        f.name + '  ' + (m?.speed ?? 0).toFixed(0) + ' km/h'
      car.label.style.background = f.look.color
      if (i) car.opacity(ghostOpacity(car.vehicle.position))
    })
    if (pose) {
      camera.position.copy(pose.eye)
      controls.target.copy(pose.aim)
      controls.update()
    } else follow(settings, frames)
    render()
  }
  view('全景')
  return {
    track,
    // 编码期间复用当前渲染器，固定输出像素，避免创建第二套 4K 纹理和车模。
    capture(width: number, height: number) {
      const prior = {
        mode,
        position: camera.position.clone(),
        target: controls.target.clone(),
        ratio: renderer.getPixelRatio(),
        last: last?.clone(),
        previousYaw,
        cameraTarget,
      }
      function size(w: number, h: number, ratio: number) {
        renderer.setPixelRatio(ratio)
        renderer.setSize(w, h, false)
        camera.aspect = w / h
        camera.updateProjectionMatrix()
        actors.forEach((car) =>
          car.trail.material.uniforms.viewport.value.set(w, h),
        )
      }
      const restoreLight = movieLighting(scene, scenery, span, renderer.capabilities.maxTextureSize, circuit)
      // 两车复用同一张柔边接触阴影，避免次车底下出现硬边黑盘。
      const shadows = actors.slice(1).map(({ ground }) => {
        const previous = ground.material
        ground.material = previous.clone()
        ground.material.map = lights.contactMap
        ground.material.opacity = 0.78
        return () => {
          ground.material.dispose()
          ground.material = previous
        }
      })
      filming = true
      controls.enabled = false
      function restore() {
        shadows.forEach(reset => reset())
        restoreLight()
        filming = false
        controls.enabled = true
        if (dead) return
        size(host.clientWidth, host.clientHeight, prior.ratio)
        renderer.setSize(host.clientWidth, host.clientHeight)
        view(prior.mode)
        camera.position.copy(prior.position)
        controls.target.copy(prior.target)
        last = prior.last
        previousYaw = prior.previousYaw
        cameraTarget = prior.cameraTarget
        controls.update()
      }
      try {
        size(width, height, 1)
      } catch (e) {
        restore()
        throw e
      }
      return {
        restore,
        canvas: renderer.domElement,
        valid: () => !dead && !renderer.getContext().isContextLost(),
        keyframe: (a: number[], b: number[], k: number) => {
          camera.position.fromArray(a).lerp(new T.Vector3().fromArray(b), k)
          controls.target
            .fromArray(a, 3)
            .lerp(new T.Vector3().fromArray(b, 3), k)
          controls.update()
          render()
        },
      }
    },
    cameraPose: () => [
      ...camera.position.toArray(),
      ...controls.target.toArray(),
    ],
    clearCars() {
      actors.forEach((c) => c.hide())
      render()
    },
    select: lab.select,
    multi,
    async selectCar(
      i: number,
      model: Parameters<typeof lab.select>[0],
      kit: number,
    ) {
      const car = actors[i]
      await car.lab.select(model, kit)
      if (!dead) {
        car.resetTint()
        car.opacity(i ? ghostOpacity(car.vehicle.position) : 1)
        render()
      }
    },
    view,
    frame,
    dispose() {
      dead = true
      for (const car of actors) {
        car.lab.dispose()
        car.label.remove()
      }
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
      renderer.forceContextLoss()
      renderer.domElement.remove()
    },
  }
}

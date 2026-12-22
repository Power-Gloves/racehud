import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { clubDriver, clubKart, factoryPaint } from './clubKart'
import { supportsDriver } from './driver'
import type { Look } from './Appearance'
import { wheelRig, type Wheels } from './motion'
import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

export interface Model {
  key: string
  name: string
  angle: number
  by: string
  license: string
  url: string
  local?: boolean
}
export const kits = [
  '原版',
  'Tony Kart',
  'Kosmic',
  'LN Kart',
  'CS55',
  'Redspeed',
  'Exprit',
  'Gillard',
  'EOS',
  'RICCIARDO',
]
const kartModule = (file: string) =>
  import(/* @vite-ignore */ new URL('./karts/' + file + '.mjs', document.baseURI).href)

function release(root: T.Object3D) {
  const resources = new Set<T.Material | T.Texture | T.BufferGeometry>()
  root.traverse((o) => {
    if (!(o instanceof T.Mesh)) return
    resources.add(o.geometry)
    for (const m of [o.material].flat()) {
      resources.add(m)
      for (const t of Object.values(m))
        if (t instanceof T.Texture) resources.add(t)
    }
  })
  // Three 的阴影材质在换车后还可能引用上帧贴图，不能提前关闭共享的 ImageBitmap。
  resources.forEach((r) => r.dispose())
}

// 使用展厅本地的 UV 和绘制函数，换装时还原原材质及 UV。
async function dress(root: T.Object3D, k: number, active: () => boolean) {
  if (!k) return () => {}
  const { part, uv, paint, kits: colors } = await kartModule('paint')
  const ric = k === 9 ? await kartModule('ricciardo/map') : null
  const art = ric ? (await kartModule('ricciardo/images')).default : null
  const maps = new Map<string, T.Texture>()
  const undo: (() => void)[] = []
  const clear = () => {
    undo.forEach((fn) => fn())
    maps.forEach((t) => t.dispose())
  }
  try {
    if (art)
      await Promise.all(
        Object.keys(art).map(async (key) => {
          const tex = await new T.TextureLoader().loadAsync(art[key])
          maps.set(key, tex)
        }),
      )
    if (!active()) {
      clear()
      return () => {}
    }
    root.traverse((o) => {
      if (!(o instanceof T.Mesh)) return
      const n = o.name,
        m = o.material,
        t = ric ? ric.ricPart(n) : part(n)
      let color = '',
        metal = 0.13,
        rough = 0.31
      if (t) color = '#ffffff'
      else if (m.name === 'Proto_SidepodPlasticBlack')
        color = k === 9 ? '#111932' : '#' + colors[k][1].split(' ')[0]
      else if (m.name === 'Proto_PaintedMetal')
        color = [
          '',
          '#00804b',
          '#35256c',
          '#1137bf',
          '#121212',
          '#ce1614',
          '#ef5216',
          '#c82712',
          '#151720',
          '#14377e',
        ][k]
      else if (n.includes('WheelRim')) {
        color = k === 9 ? '#181921' : '#d9ae68'
        metal = 0.72
      } else if (n.includes('SteeringWheelOTKRim')) {
        color =
          k === 9
            ? '#18284c'
            : m.name.includes('Velvet')
              ? [
                  '',
                  '#d92229',
                  '#373194',
                  '#1743b9',
                  '#d63915',
                  '#c61810',
                  '#242426',
                  '#cc3120',
                  '#25272a',
                ][k]
              : k === 1
                ? '#f5efe0'
                : '#202123'
        rough = 0.62
      } else if (n.includes('AirboxSticker')) color = '#52555a'
      else return
      const geom = o.geometry,
        old = geom.attributes.uv,
        next = (o.material = m.clone())
      undo.push(() => {
        next.dispose()
        o.material = m
        if (t) old ? geom.setAttribute('uv', old) : geom.deleteAttribute('uv')
      })
      next.map = null
      next.color.set(color)
      next.metalness = metal
      next.roughness = rough
      if (!t) return
      const pos = geom.attributes.position,
        arr = new Float32Array(pos.count * 2)
      for (let i = 0; i < pos.count; i++)
        arr.set(
          (ric ? ric.ricUV : uv)(t, pos.getX(i), pos.getY(i), pos.getZ(i)),
          i * 2,
        )
      geom.setAttribute('uv', new T.BufferAttribute(arr, 2))
      if (!maps.has(t))
        maps.set(
          t,
          new T.CanvasTexture(paint(document.createElement('canvas'), k, t)),
        )
      const texture = maps.get(t)!
      texture.colorSpace = T.SRGBColorSpace
      texture.anisotropy = 8
      next.map = texture
    })
    return clear
  } catch (error) {
    clear()
    throw error
  }
}

export function showroom(
  parent: T.Group,
  basic: T.Group,
  render: () => void,
  status: (s: string) => void,
) {
  let current: T.Group | undefined,
    key = '',
    version = 0,
    undo = () => {}
  let wheels: Wheels | undefined
  let rear = 0.93
  let pending: AbortController | undefined
  let cockpit: T.Group | undefined
  let paintKart: ReturnType<typeof clubKart> | undefined
  let pilot: T.Group | undefined
  let movePilot: ReturnType<typeof clubDriver> | undefined
  let ready = Promise.resolve()
  let lastKit: number | undefined
  function removePilot() {
    if (pilot) {
      pilot.removeFromParent()
      release(pilot)
    }
    pilot = movePilot = undefined
  }
  function clear() {
    removePilot()
    cockpit = undefined
    paintKart = undefined
    undo()
    undo = () => {}
    if (current) {
      parent.remove(current)
      release(current)
    }
    rear = 0.93
    wheels = undefined
    current = undefined
    key = ''
    basic.visible = true
  }
  async function load(model: Model | undefined, kit: number, sport: boolean) {
    const id = ++version,
      active = () => id === version
    pending?.abort()
    const request = new AbortController()
    pending = request
    const target = model?.key ?? ''
    const change = key !== target
    if (!model && change) clear()
    if (!sport) removePilot()
    if (model && change) status('正在载入 ' + model.name + '…')
    try {
      if (model && change) {
        const base = model.local ? '/__mailang/' : './karts/'
        const response = await fetch(base + model.key + '.glb', {
          signal: request.signal,
        })
        if (!response.ok) throw Error()
        const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(
          await response.arrayBuffer(),
          '',
        )
        const root = gltf.scene
        if (!active()) {
          release(root)
          return
        }
        root.rotation.y += T.MathUtils.degToRad(model.angle + 180)
        const bounds = new T.Box3().setFromObject(root, true)
        const center = bounds.getCenter(new T.Vector3()),
          size = bounds.getSize(new T.Vector3())
        if (!size.x || !Number.isFinite(size.x)) {
          release(root)
          throw Error()
        }
        root.position.sub(new T.Vector3(center.x, bounds.min.y, center.z))
        const group = new T.Group()
        group.add(root)
        group.scale.setScalar(1.32 / size.x)
        group.position.y = -0.095
        clear()
        rear = (size.z * group.scale.x) / 2
        wheels = wheelRig(group)
        current = group
        key = model.key
        parent.add(group)
        if (factoryPaint[key]) {
          cockpit = root
          paintKart = clubKart(root, key)
        }
        basic.visible = false
      }
      if (key === 'mod' && current && (change || kit !== lastKit)) {
        undo()
        undo = () => {}
        lastKit = undefined
        const restore = await dress(current, kit, active)
        if (!active()) return
        undo = restore
        lastKit = kit
      }
      if (sport && supportsDriver(key) && !pilot) {
        try {
          const response = await fetch('./karts/mc-driver.glb', { signal: request.signal })
          if (!response.ok) throw Error('车手模型不可用')
          const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(await response.arrayBuffer(), '')
          if (!active()) {
            release(scene)
            return
          }
          pilot = scene
          movePilot = clubDriver(scene)
          if (cockpit) cockpit.add(scene)
          else {
            const mount = new T.Group()
            mount.position.y = -0.095
            mount.add(scene)
            pilot = mount
            parent.add(mount)
          }
        } catch (error) {
          if (!active()) return
          removePilot()
          status('车手载入失败，已显示简化车手。')
          render()
          return
        }
      }
      status('')
      render()
    } catch (e) {
      if (active()) {
        clear()
        status((model?.name ?? '车模') + ' 载入失败，已显示简化车模。')
        render()
        console.warn(e)
      }
    }
  }
  return {
    select(model: Model | undefined, kit: number, sport = false) {
      ready = load(model, kit, sport)
      return ready
    },
    get ready() {
      return ready
    },
    update(look: Look, steer: number, lat: number, long: number) {
      paintKart?.(look, steer)
      if (!movePilot || !pilot) return false
      if (look.driver) movePilot(look, steer, lat, long, key)
      return true
    },
    showPilot(visible: boolean) {
      if (pilot) pilot.visible = visible
    },
    get wheels() {
      return wheels
    },
    get key() {
      return key
    },
    get current() {
      return current
    },
    get rear() {
      return rear
    },
    dispose() {
      version++
      pending?.abort()
      clear()
    },
  }
}

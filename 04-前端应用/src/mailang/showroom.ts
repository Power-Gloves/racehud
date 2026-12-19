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
  resources.forEach((r) => {
    if (r instanceof T.Texture) r.image?.close?.()
    r.dispose()
  })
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
  function clear() {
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
  async function select(model: Model | undefined, kit: number) {
    const id = ++version,
      active = () => id === version
    pending?.abort()
    if (!model) {
      clear()
      status('')
      render()
      return
    }
    status('正在载入 ' + model.name + '…')
    try {
      if (key !== model.key) {
        pending = new AbortController()
        const base = model.local ? '/__mailang/' : './karts/'
        const response = await fetch(base + model.key + '.glb', {
          signal: pending.signal,
        })
        if (!response.ok) throw Error()
        const gltf = await new GLTFLoader().parseAsync(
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
        basic.visible = false
      }
      undo()
      undo = () => {}
      if (key === 'mod' && current) {
        const restore = await dress(current, kit, active)
        if (!active()) return
        undo = restore
      }
      status('')
      render()
    } catch (e) {
      if (active()) {
        clear()
        status(model.name + ' 载入失败，已显示简化车模。')
        render()
        console.warn(e)
      }
    }
  }
  return {
    select,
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

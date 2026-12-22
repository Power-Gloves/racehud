import * as T from 'three'
import { overviewBounds } from './overview'
import { loadVenue, release } from './venueModel'
import type { Track } from '../tracks/coordinates'

// 轮胎、接触阴影和尾迹每帧会多次查询高度。加载一次后以 20 cm 网格做双线性插值。
// 只采路面、标线和路肩，不能让车爬上龙门架、轮胎墙或建筑。
function surface(model: T.Object3D, track: Track) {
  const bounds = overviewBounds(track), scale = 5
  const x0 = bounds.left - 8, z0 = bounds.far - 8
  const w = Math.ceil((bounds.right - x0 + 8) * scale)
  const h = Math.ceil((bounds.near - z0 + 8) * scale)
  const data = new Float32Array(w * h).fill(-Infinity)
  const a = new T.Vector3(), b = a.clone(), c = a.clone()
  model.traverse(o => {
    if (!(o instanceof T.Mesh)) return
    const { position, color, uv } = o.geometry.attributes
    const indices = o.geometry.index
    function point(v: T.Vector3, i: number) {
      v.fromBufferAttribute(position, i).applyMatrix4(o.matrixWorld)
      v.x = (v.x - x0) * scale
      v.z = (v.z - z0) * scale
    }
    for (let i = 0; i < indices.count; i += 3) {
      const j = indices.getX(i)
      // 转换工具导出的沥青色 #414750（线性 RGB8），白色地面标线及 UV 第 2 行路肩。
      const asphalt = Math.round(color.getX(j) * 255) === 13 &&
        Math.round(color.getY(j) * 255) === 16 && Math.round(color.getZ(j) * 255) === 20
      if (!asphalt && uv.getY(j) < .5 && color.getX(j) < .89) continue
      point(a, j)
      point(b, indices.getX(i + 1))
      point(c, indices.getX(i + 2))
      const bx = b.x - a.x, bz = b.z - a.z, cx = c.x - a.x, cz = c.z - a.z
      const det = bx * cz - bz * cx
      if (Math.abs(det) < 1e-6) continue
      const right = Math.min(w - 1, Math.max(a.x, b.x, c.x))
      const bottom = Math.min(h - 1, Math.max(a.z, b.z, c.z))
      const left = Math.max(0, Math.ceil(Math.min(a.x, b.x, c.x)))
      for (let z = Math.max(0, Math.ceil(Math.min(a.z, b.z, c.z))); z <= bottom; z++) {
        for (let x = left; x <= right; x++) {
          const u = ((x - a.x) * cz - (z - a.z) * cx) / det
          const v = ((z - a.z) * bx - (x - a.x) * bz) / det
          if (u < 0 || v < 0 || u + v > 1) continue
          const k = z * w + x
          data[k] = Math.max(data[k], a.y + u * (b.y - a.y) + v * (c.y - a.y))
        }
      }
    }
  })
  // 将路缘高程延伸至邻近缓冲区，避免漂移到路肩外时突然掉到零高程。
  const queue = new Int32Array(data.length)
  let count = 0
  for (let k = 0; k < data.length; k++) if (Number.isFinite(data[k])) queue[count++] = k
  if (!count) throw Error('赛道路面数据缺失')
  function fill(k: number, from: number) {
    if (data[k] !== -Infinity) return
    data[k] = data[from]
    queue[count++] = k
  }
  for (let i = 0; i < count; i++) {
    const k = queue[i]
    if (k % w) fill(k - 1, k)
    if (k % w < w - 1) fill(k + 1, k)
    fill(k - w, k)
    fill(k + w, k)
  }
  return (x: number, z: number) => {
    const u = (x - x0) * scale, v = (z - z0) * scale
    const i = Math.floor(u), j = Math.floor(v), k = j * w + i
    if (i < 0 || i >= w - 1 || j < 0 || j >= h - 1) return 0
    const dx = u - i, dz = v - j
    return (1 - dz) * ((1 - dx) * data[k] + dx * data[k + 1]) +
      dz * ((1 - dx) * data[k + w] + dx * data[k + w + 1]) - .065
  }
}

export function modelCircuit(scene: T.Scene, track: Track, host: HTMLElement) {
  const abort = new AbortController()
  const label = document.createElement('div')
  label.className = 'ml-no-track'
  label.setAttribute('role', 'status')
  label.textContent = '正在载入赛道…'
  host.append(label)
  let sample = (_x: number, _z: number) => 0
  let texture: T.DataTexture | undefined
  const ready = loadVenue(track.id, abort.signal).then(({ model, stripes }) => {
    if (abort.signal.aborted) {
      stripes.dispose()
      release(model)
      return false
    }
    texture = stripes
    scene.add(model)
    sample = surface(model, track)
    const box = new T.Box3().setFromObject(model)
    const { x, z } = box.getCenter(new T.Vector3())
    const ground = new T.Mesh(new T.PlaneGeometry(box.max.x - box.min.x + 60, box.max.z - box.min.z + 60),
      new T.MeshBasicMaterial({ color: 0x507e49 }))
    ground.rotation.x = -Math.PI / 2
    ground.position.set(x, box.min.y - .1, z)
    scene.add(ground)
    label.remove()
    return true
  }).catch(() => {
    label.textContent = '赛道模型加载失败，请返回后重试'
    return false
  })
  return {
    ready, height: (x: number, z: number) => sample(x, z),
    dispose() { abort.abort(); label.remove(); texture?.dispose() },
  }
}

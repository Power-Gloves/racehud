import { useEffect, useRef, useState } from 'react'
import * as T from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { boostWheelZoom } from './wheelZoom'
import { loadVenue, release } from './venueModel'
import routes from '../tracks/mycarting.json'
import { overviewPose } from './overview'

// 缩略图与巡览直接使用模型坐标，实车匹配时再建立地理投影。
export const venues = routes.map(({ route, ...meta }) => ({
  ...meta,
  sections: route.map(([x, h, y]) => ({ x, y, h })),
}))
type Venue = typeof venues[number]
const views = ['全景', '俯视', '巡览'] as const
type View = typeof views[number]

function mount(host: HTMLDivElement, venue: Venue, slider: HTMLInputElement, report: (s: string) => void) {
  const renderer = new T.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  host.appendChild(renderer.domElement)
  const scene = new T.Scene()
  scene.background = new T.Color(0x202327)
  const camera = new T.PerspectiveCamera(39, 1, 0.3, 1800)
  const controls = new OrbitControls(camera, renderer.domElement)
  const removeWheelZoom = boostWheelZoom(renderer.domElement, controls)
  controls.maxPolarAngle = 1.45
  controls.minDistance = 4
  controls.maxDistance = 1450
  controls.zoomToCursor = true
  const path = new T.CatmullRomCurve3(
    venue.sections.map(p => new T.Vector3(p.x, p.h, p.y)), true,
  )
  path.arcLengthDivisions = venue.sections.length * 4
  const x = venue.sections.map(p => p.x), z = venue.sections.map(p => p.y)
  const bounds = {
    left: Math.min(...x) - 10, right: Math.max(...x) + 10,
    far: Math.min(...z) - 10, near: Math.max(...z) + 10,
  }
  const ground = new T.Mesh(
    new T.PlaneGeometry(bounds.right - bounds.left + 60, bounds.near - bounds.far + 60),
    new T.MeshBasicMaterial({ color: 0x507e49 }),
  )
  ground.rotation.x = -Math.PI / 2
  ground.position.set((bounds.left + bounds.right) / 2, Math.min(...venue.sections.map(p => p.h)) - .2, (bounds.far + bounds.near) / 2)
  const sun = new T.DirectionalLight(0xfff8ed, 1.7)
  sun.position.set(-4, 9, 3)
  scene.add(ground, sun, new T.HemisphereLight(0xf5faff, 0xb3bdc7, 1.85))
  let view: View = '全景', disposed = false, ready = false, frame = 0
  let distance = 0, last = 0, paused = false
  const draw = () => renderer.render(scene, camera)
  const point = (s: number) => path.getPointAt(T.MathUtils.euclideanModulo(s, venue.length) / venue.length)
  function fly(now: number) {
    distance = (distance + Math.min(60, now - last) * .016) % venue.length
    slider.value = String(distance)
    last = now
    camera.position.copy(point(distance))
    camera.position.y += 16
    camera.lookAt(point(distance + 15))
    draw()
    if (!paused) frame = requestAnimationFrame(fly)
  }
  function setView(next: View) {
    view = next
    cancelAnimationFrame(frame)
    controls.enabled = view !== '巡览'
    controls.enableRotate = view === '全景'
    if (view === '巡览') {
      last = performance.now()
      if (ready) fly(last)
      return
    }
    const { x, z, distance, sin, cos } = overviewPose(bounds, camera.aspect, camera.fov, view === '俯视', host.clientHeight)
    camera.position.set(x, distance * sin, z + distance * cos)
    controls.target.set(x, 0, z)
    controls.update()
    draw()
  }
  const observer = new ResizeObserver(() => {
    const w = host.clientWidth, h = host.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    setView(view)
  })
  observer.observe(host)
  controls.addEventListener('change', draw)
  const abort = new AbortController()
  let stripes: T.DataTexture | undefined
  async function load() {
    const loaded = await loadVenue(venue.id, abort.signal)
    const { model } = loaded
    if (disposed) {
      loaded.stripes.dispose()
      return release(model)
    }
    stripes = loaded.stripes
    scene.add(model)
    ready = true
    setView(view)
    report('')
  }
  void load().catch(() => { if (!disposed) report('模型加载失败，请检查网络后重新打开') })
  return {
    setView,
    pause(value: boolean, at = distance) {
      paused = value
      distance = at
      setView('巡览')
    },
    dispose() {
      disposed = true
      abort.abort()
      cancelAnimationFrame(frame)
      observer.disconnect()
      removeWheelZoom()
      controls.dispose()
      stripes?.dispose()
      release(scene)
      renderer.dispose()
      renderer.forceContextLoss()
      renderer.domElement.remove()
    },
  }
}

export function VenuePreview({ venue, close }: { venue: Venue; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const slider = useRef<HTMLInputElement>(null)
  const [paused, setPaused] = useState(false)
  const viewer = useRef<ReturnType<typeof mount>>()
  const [view, select] = useState<View>('全景')
  const [message, report] = useState('正在加载赛道…')
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    try {
      viewer.current = mount(host.current!, venue, slider.current!, report)
    } catch {
      report('三维预览需要 WebGL 2，请开启硬件加速')
    }
    return () => {
      viewer.current?.dispose()
      el.close()
    }
  }, [venue])
  return (
    <dialog className="venue-preview" ref={dialog} aria-label={venue.name}
      onKeyDown={e => e.stopPropagation()} onCancel={close}>
      <header>
        <button onClick={close}>‹ 赛道库</button>
        <strong>{venue.name}</strong>
        <div className="ml-segments">
          {views.map(v => <button key={v} aria-pressed={v === view} disabled={!!message}
            onClick={() => { select(v); viewer.current?.setView(v) }}>{v}</button>)}
        </div>
      </header>
      <div className="venue-stage">
        <div ref={host} className="ml-host" />
        {message && <span role="status">{message}</span>}
      </div>
      <div className="venue-seek" hidden={view !== '巡览'}>
        <button onClick={() => {
          viewer.current?.pause(!paused)
          setPaused(!paused)
        }}>{paused ? '继续' : '暂停'}</button>
        <input ref={slider} type="range" aria-label="巡览距离（米）" min={0} max={venue.length}
          defaultValue={0} step={0.1} onChange={e => {
            viewer.current?.pause(true, e.currentTarget.valueAsNumber)
            setPaused(true)
          }} />
      </div>
      <footer>
        <span>MyCarting · 约 {venue.length} m · 导入完整圈可自动匹配</span>
        <span>{view === '巡览' ? '沿模型中心线巡览' : '拖动查看 · 滚轮或双指缩放'}</span>
      </footer>
    </dialog>
  )
}

import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

// 在 OrbitControls 处理滚轮前临时提速，保留双指捏合和中键拖动的原始灵敏度。
export function boostWheelZoom(canvas: HTMLCanvasElement, controls: OrbitControls) {
  const normal = controls.zoomSpeed
  function beforeWheel(event: WheelEvent) {
    if (event.ctrlKey) return
    // 距离目标 5 到 20 米之间平滑过渡，近看车辆时方便微调。
    const t = Math.max(0, Math.min(1, (controls.getDistance() - 5) / 15))
    controls.zoomSpeed = normal * (1.5 + t)
  }
  function restore() {
    controls.zoomSpeed = normal
  }
  canvas.addEventListener('wheel', beforeWheel, { capture: true, passive: true })
  canvas.addEventListener('wheel', restore, { passive: true })
  return () => {
    canvas.removeEventListener('wheel', beforeWheel, true)
    canvas.removeEventListener('wheel', restore)
  }
}

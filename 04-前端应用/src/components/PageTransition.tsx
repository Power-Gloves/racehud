import { createContext, startTransition, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import TrackLoading from './TrackLoading'

const MIN_VISIBLE = 600
const MEDIA_WAIT = 2500
const FADE = 150
const titles = { work: '正在返回工作台', track: '正在载入赛道', compare: '正在载入对比分析' }
type Destination = keyof typeof titles
type SwitchPage = (to: Destination, change: () => void) => void
const Navigation = createContext<SwitchPage>((_, change) => change())
export const usePageTransition = () => useContext(Navigation)

// 覆盖层独立于三个页面，包括渲染到 body 的视频对比页。
export function PageTransition({ children }: { children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const busy = useRef(false)
  const [job, setJob] = useState<{ to: Destination; change: () => void }>()
  const [committed, setCommitted] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const started = useRef(0)
  const navigate = useCallback<SwitchPage>((to, change) => {
    if (busy.current) return
    busy.current = true
    setJob({ to, change })
  }, [])

  useLayoutEffect(() => {
    const layer = dialog.current
    if (!job || !layer) return
    layer.showModal()
    started.current = performance.now()
    const block = (e: KeyboardEvent) => {
      e.stopImmediatePropagation()
      e.preventDefault()
    }
    window.addEventListener('keydown', block, true)
    // 先让浏览器绘制遮罩，再开始匹配圈次和创建三维场景。
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        startTransition(() => {
          job.change()
          setCommitted(true)
        })
      })
    })
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('keydown', block, true)
      layer.close()
      busy.current = false
    }
  }, [job])

  useEffect(() => {
    if (!committed || !job) return
    const mounted = performance.now()
    let timer: number
    let frame: number
    function reveal() {
      const videos = document.querySelectorAll<HTMLVideoElement>('.ml-studio video, .lap-compare video')
      const waiting = Array.from(videos).some(v => !v.error && (v.readyState < 2 || v.seeking))
      if (waiting && performance.now() - mounted < MEDIA_WAIT) {
        timer = window.setTimeout(reveal, 50)
        return
      }
      setLeaving(true)
      timer = window.setTimeout(() => {
        setJob(undefined)
        setCommitted(false)
        setLeaving(false)
      }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : FADE)
    }
    // 等目标页提交、场景初始化并绘制首帧。解码异常时交回页面显示错误。
    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        timer = window.setTimeout(reveal, Math.max(0, MIN_VISIBLE - (performance.now() - started.current)))
      })
    })
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
    }
  }, [committed, job])

  return (
    <Navigation.Provider value={navigate}>
      {children}
      {job && <dialog className="page-transition" ref={dialog} aria-label={titles[job.to]}
        onCancel={e => e.preventDefault()} style={{ opacity: leaving ? 0 : 1, transitionDuration: FADE + 'ms' }}>
        <TrackLoading label={titles[job.to]} />
      </dialog>}
    </Navigation.Provider>
  )
}

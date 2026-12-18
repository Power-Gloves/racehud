import { CameraArt } from './LibraryPanel'
import { videoLayout, HUD_W, HUD_H } from '../themes/layout'
import { nextFrame } from '../telemetry/frameStep'
import { forwardRef, ReactNode, useEffect, useRef, useState } from 'react'
import type { VideoFile } from '../types'

export interface VideoMeta {
  duration: number
  width: number
  height: number
}

interface Props {
  rotation: number
  onRotate: () => void
  activity?: ReactNode
  sourceLabel?: string
  disabled?: boolean
  video: VideoFile | null
  videoMeta: VideoMeta | null
  currentTime: number
  onTimeUpdate: (t: number) => void
  onLoaded: (m: VideoMeta) => void
  /** HUD 叠加层，永远渲染（包括无视频时） */
  hudOverlay?: ReactNode
  /** 数据是否就绪（用于显示空状态文案） */
  hasData?: boolean
  onPick: () => void
  onReplay?: () => void
}

const PreviewStage = forwardRef<HTMLVideoElement, Props>(
  ({ rotation, onRotate, activity, sourceLabel, disabled, video, videoMeta, currentTime, onTimeUpdate, onLoaded, hudOverlay, hasData, onReplay, onPick }, ref) => {
    const [mediaError, setMediaError] = useState(false)
    const [playing, setPlaying] = useState(false)
    useEffect(() => { setMediaError(false); setPlaying(false) }, [video])
    const stepTask = useRef(Promise.resolve())
    const wrapRef = useRef<HTMLDivElement>(null)
    const stageWrapRef = useRef<HTMLDivElement>(null)

    const ratio = HUD_W / HUD_H
    const { boxWidth, boxHeight } = videoLayout(HUD_W, HUD_H, rotation, videoMeta?.width || HUD_W, videoMeta?.height || HUD_H)
    // 用 ResizeObserver 算 stage 在父容器内 contain 的实际尺寸
    const [stage, setStage] = useState<{ w: number; h: number }>({ w: 0, h: 0 })
    useEffect(() => {
      const el = stageWrapRef.current
      if (!el) return
      const ro = new ResizeObserver(() => {
        const pw = el.clientWidth
        const ph = el.clientHeight
        if (pw <= 0 || ph <= 0) return
        // 在 (pw, ph) 范围内 contain 一个 ratio 的盒子
        let w = pw
        let h = pw / ratio
        if (h > ph) { h = ph; w = ph * ratio }
        setStage({ w: Math.floor(w), h: Math.floor(h) })
      })
      ro.observe(el)
      return () => ro.disconnect()
    }, [ratio])

    // 同步播放状态（视频元素的 onPlay/onPause）
    useEffect(() => {
      const v = (ref as React.RefObject<HTMLVideoElement>).current
      if (!v) return
      const onPlay = () => setPlaying(true)
      const onPause = () => setPlaying(false)
      v.addEventListener('play', onPlay)
      v.addEventListener('pause', onPause)
      return () => {
        v.removeEventListener('play', onPlay)
        v.removeEventListener('pause', onPause)
      }
    }, [video, ref])

    function getVideo() {
      return (ref as React.RefObject<HTMLVideoElement>).current
    }

    function togglePlay() {
      const v = getVideo()
      if (!v) return
      if (disabled) return
      if (v.paused) void v.play().catch(e => { if (e.name !== 'AbortError') setMediaError(true) })
      else v.pause()
    }

    function stepFrame(dir: 1 | -1) {
      const v = getVideo()
      if (!v) return
      v.pause()
      if (!video) return
      const src = v.src
      stepTask.current = stepTask.current.then(async () => {
        if (v.src !== src) return
        const result = await nextFrame(video.file, v.currentTime, dir).catch(() => v.currentTime + dir / 30)
        if (v.src === src && v.paused) v.currentTime = Math.max(0, Math.min(v.duration || 0, result))
      })
    }

    function fullscreen() {
      const el = wrapRef.current
      if (!el) return
      if (document.fullscreenElement) document.exitFullscreen()
      else el.requestFullscreen?.()
    }

    function onProgressMouseDown(e: React.MouseEvent<HTMLDivElement>) {
      const v = getVideo()
      const dur = v?.duration || videoMeta?.duration || 0
      if (!dur) return
      const track = e.currentTarget
      const seek = (clientX: number) => {
        const rect = track.getBoundingClientRect()
        const ratio = clamp((clientX - rect.left) / rect.width, 0, 1)
        if (v) v.currentTime = dur * ratio
        else onTimeUpdate(dur * ratio)
      }
      seek(e.clientX)
      const move = (ev: MouseEvent) => seek(ev.clientX)
      const up = () => {
        window.removeEventListener('mousemove', move)
        window.removeEventListener('mouseup', up)
      }
      window.addEventListener('mousemove', move)
      window.addEventListener('mouseup', up)
    }

    const duration = videoMeta?.duration ?? 0
    const progress = duration > 0 ? clamp(currentTime / duration, 0, 1) : 0

    // 分辨率徽章
    const resBadge = videoMeta?.width ? `${videoMeta.width} × ${videoMeta.height}` : null
    const filename = video?.name ?? (hasData ? '数据预览模式' : '未选择视频')

    return (
      <div
        ref={wrapRef}
        className="stage relative flex h-full w-full flex-col overflow-hidden rounded-lg border-2 border-[#404243] text-base text-white bg-[#1A1A1A]"
      >
        {/* 1. Header */}
        <div className="flex w-full items-center justify-between px-5 pt-4 pb-1.5 shrink-0">
          <div className="flex w-full items-center gap-x-3 min-w-0">
            <FolderIcon className="h-[26px] w-[26px] shrink-0 text-white" />
            <span className="flex-1 min-w-0 overflow-hidden text-ellipsis whitespace-nowrap">
              {filename}
            </span>
            {sourceLabel && <span className="text-xs text-amber-200 shrink-0">{sourceLabel}</span>}
            {resBadge && (
              <span className="flex-none rounded border border-dashed border-[#404243] bg-[#181818] px-3 py-0.5 text-xs font-light">
                {resBadge}
              </span>
            )}
          </div>
        </div>

        {/* 2. 视频 + HUD overlay 区。
            关键：stage 内部按视频原生分辨率（如 1920×1080）固定渲染，
            外层 transform scale 缩到当前显示大小。这样 widget 在所有显示尺寸下
            视觉比例严格一致——预览效果 = 全屏效果 = 导出效果（WYSIWYG）。 */}
        <div
          ref={stageWrapRef}
          className="relative flex-auto overflow-hidden min-h-0 flex items-center justify-center p-3"
        >
          <div
            className="relative bg-black shadow-lg"
            style={{
              width: !video && !hasData ? '100%' : stage.w || 'auto',
              height: !video && !hasData ? '100%' : stage.h || 'auto',
            }}
          >
            {/* 内部画布：固定 1920 宽（跟视频真实分辨率脱钩），所有 widget 在 1920 坐标系里画。
                视频元素 absolute fill 自适应；这样 1080p / 4K 视频 HUD 视觉一致。 */}
            {(() => {
              const INNER_W = HUD_W
              const innerH = HUD_H
              const displayScale = stage.w > 0 ? stage.w / INNER_W : 0
              return (
                <div
                  style={{
                    width: INNER_W,
                    height: innerH,
                    transform: `scale(${displayScale})`,
                    transformOrigin: 'top left',
                    position: 'absolute',
                    top: 0,
                    left: 0,
                  }}
                >
                  {video && (
                    <video
                      ref={ref}
                      src={video.url}
                      style={{ position:'absolute', left:'50%', top:'50%', objectFit:'contain',
                        width: boxWidth, height: boxHeight,
                        transform: 'translate(-50%, -50%) rotate(' + rotation + 'deg)' }}
                      onError={() => setMediaError(true)}
                      onLoadedMetadata={(e) => {
                        const v = e.currentTarget
                        if (!v.videoWidth) setMediaError(true)
                        onLoaded({ duration: v.duration, width: v.videoWidth, height: v.videoHeight })
                      }}
                      onTimeUpdate={(e) => onTimeUpdate(e.currentTarget.currentTime)}
                      onClick={togglePlay}
                    />
                  )}
                  {/* HUD overlay 在 1920 坐标系里按 placement 百分比定位 */}
                  {hudOverlay}
                </div>
              )
            })()}

            {video && mediaError && (
              <span role="alert" className="absolute top-1/2 w-full p-2 text-center text-xs bg-black/80 text-amber-200">
                浏览器无法预览此视频轨，请检查 HEVC 支持或更换视频
              </span>
            )}
            {!video && !hasData && (
              <div className="stage-intro">
                <CameraArt />
                <h2>导入赛道素材</h2>
                <span>拖入视频或 GPS 日志</span>
                <button type="button" onClick={onPick} disabled={disabled}>选择素材</button>
              </div>
            )}
            {!video && hasData && (
              <button type="button" disabled={!onReplay || disabled} onClick={onReplay}
                className="absolute top-3 right-3 z-10 rounded-lg bg-[#087aea] px-4 py-2 text-sm font-semibold text-white shadow-md hover:bg-[#1689ff] disabled:opacity-50">
                GPS 复盘 →
              </button>
            )}
          </div>
          {activity}
        </div>

        {/* 3. 进度条 */}
        <div className="flex items-center gap-x-3 px-4 pt-3 shrink-0">
          <div className="flex items-center gap-x-1 text-sm text-white font-mono tabular-nums shrink-0">
            <span>{formatVideoTime(currentTime)}</span>
            <span className="text-[#9E9C9C]">/</span>
            <span className="text-[#9E9C9C]">{formatVideoTime(duration)}</span>
          </div>
          <div
            className={`relative h-1.5 flex-auto rounded-full bg-[#323232] ${
              video ? 'cursor-pointer' : 'cursor-not-allowed opacity-40'
            }`}
            style={{
              background: `linear-gradient(90deg, var(--accent) ${progress * 100}%, #48484b ${progress * 100}%)`,
            }}
            onMouseDown={video && !disabled ? onProgressMouseDown : undefined}
          >
            <div
              className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white"
              style={{ left: `${progress * 100}%` }}
            />
          </div>
        </div>

        {/* 4. 控制条 */}
        <div className="stage-controls flex items-center justify-between px-4 py-1 shrink-0">
          <span className="stage-angle">{rotation}°</span>
          <div className="frame-controls" role="group" aria-label="视频播放控制">
            <button aria-label="上一帧" title="上一帧" onClick={() => stepFrame(-1)} disabled={!video || disabled}>
              <svg viewBox="0 0 20 20" aria-hidden="true" fill="currentColor"><path d="M3 4h2v12H3zm13 0v12L6 10z"/></svg>
              <span>上一帧</span>
            </button>
            <button className="frame-play" aria-label={playing ? "暂停" : "播放"} onClick={togglePlay} disabled={!video || disabled}>
              {playing ? <PauseIcon /> : <PlayIcon />}
            </button>
            <button aria-label="下一帧" title="下一帧" onClick={() => stepFrame(1)} disabled={!video || disabled}>
              <span>下一帧</span>
              <svg viewBox="0 0 20 20" aria-hidden="true" fill="currentColor"><path d="M15 4h2v12h-2zM4 4l10 6-10 6z"/></svg>
            </button>
          </div>

          {/* 右：横屏切换 / 全屏 */}
          <div className="flex gap-x-6">
            <button
              onClick={onRotate}
              disabled={!video || disabled}
              className="cursor-pointer disabled:opacity-50"
              title="旋转 90°"
            >
              <RotateIcon className="h-[28px] w-[35px]" />
            </button>
            <button
              onClick={fullscreen}
              disabled={!video || disabled}
              className="cursor-pointer disabled:opacity-50"
              title="全屏"
            >
              <FullscreenIcon className="h-[32px] w-[32px]" />
            </button>
          </div>
        </div>
      </div>
    )
  }
)
PreviewStage.displayName = 'PreviewStage'
export default PreviewStage

/* ============== 工具函数 ============== */

function clamp(v: number, lo: number, hi: number) {
  return v < lo ? lo : v > hi ? hi : v
}

function formatVideoTime(s: number): string {
  if (!Number.isFinite(s) || s < 0) return '00:00'
  const m = Math.floor(s / 60)
  const sec = Math.floor(s % 60)
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
}

/* ============== Icons (内嵌 SVG，参考 dragy 风格但简化) ============== */

function FolderIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 26 26" className={className} fill="none" stroke="currentColor" strokeWidth="1.6">
      <path d="M3 7a2 2 0 0 1 2-2h5l2 2h9a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" />
    </svg>
  )
}

function PlayIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 60 60" className={className} fill="currentColor">
      <path d="M22 16 L46 30 L22 44 Z" />
    </svg>
  )
}

function PauseIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 60 60" className={className} fill="currentColor">
      <rect x="20" y="16" width="6" height="28" rx="1" />
      <rect x="34" y="16" width="6" height="28" rx="1" />
    </svg>
  )
}

function UndoIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 34 34" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 14h13a6 6 0 0 1 0 12h-7" />
      <path d="M9 14l5-5M9 14l5 5" />
    </svg>
  )
}

function RotateIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 35 28" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="6" y="8" width="23" height="12" rx="1" />
      <path d="M3 11a8 8 0 0 1 8-8M32 17a8 8 0 0 1-8 8" />
      <path d="M3 11l-2-2M3 11l2-2M32 17l2 2M32 17l-2 2" />
    </svg>
  )
}

function FullscreenIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 12V3h9M29 12V3h-9M3 20v9h9M29 20v9h-9" />
    </svg>
  )
}

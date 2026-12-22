import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { LapInfo, Sample } from '../types'
import { lapClock, hasFinish } from '../telemetry/session'
import { measureLapDistance } from '../telemetry/lapDistance'

import type { Filmstrip } from './filmstrip'
import { interpolateSampleAt } from '../telemetry/laps'
import { SyncMarker } from './SyncMarker'

interface Props {
  onPause: () => void
  editingGate?: boolean
  relativeTime?: boolean
  strip: Filmstrip
  outputRange?: { startSec: number; endSec: number }
  /** GPS 数据起始绝对时间戳 ms（用于换算 sample，不直接决定 GPS 条在时间轴上的位置）*/
  dataStartT: number
  /** GPS 数据结束绝对时间戳 ms */
  dataEndT: number
  /** 用于在数据轨道上画速度缩略图 */
  samples: Sample[]
  /** GPS 条左端在时间轴上的位置（NLE 序列时间 ms，可被用户拖动）*/
  dataOffsetMs: number
  onDataOffsetChange: (ms: number) => void
  /** 视频条左端在时间轴上的位置（NLE 序列时间 ms，可被用户拖动）*/
  videoOffsetMs: number
  onVideoOffsetChange: (ms: number) => void
  /** 视频时长（秒）*/
  videoDuration: number
  /** Playhead 在时间轴上的位置（NLE 序列时间 ms）*/
  playheadT: number
  onPlayheadChange: (t: number) => void
  /** 当前时刻对应的 sample（顶部读数用）*/
  currentSample: Sample | null
  /** 视频文件名展示用 */
  videoName?: string
  /** 锁定模式：拖任一轨道 → 两条一起平移 / 解锁：每条独立 */
  locked: boolean
  onToggleLock: () => void
  /** 圈数据 */
  laps: LapInfo[]
  /** 跳转到某圈起点 */
  onJumpToLap: (lap: LapInfo | null) => void
  /** 自动对齐回调（可选） */
  onAutoSync?: () => void
  /** 是否正在自动对齐 */
  syncing?: boolean
  /** 导出范围选择（可视化交互） */
  exportRangeSelection?: {
    mode: 'full' | 'lap' | 'custom'
    selectedLapNum?: number
    customStartSec?: number
    customEndSec?: number
  }
  onExportRangeChange?: (selection: {
    mode: 'full' | 'lap' | 'custom'
    selectedLapNum?: number
    customStartSec?: number
    customEndSec?: number
  }) => void
}

/**
 * NLE 风格时间轴 ─ Playhead 永远在屏幕中央固定，两条轨道在两侧滚动
 *
 * 核心思想：把"当前时刻"的视觉表达从「playhead 在浮动」改成「内容在两侧滚动」
 *
 * 模型：
 *  - playheadT：当前时刻（序列时间 ms）。固定在屏幕中央
 *  - dataOffsetMs：GPS 条左端在序列时间上的位置（≠ GPS 实际时间，由用户调整对齐）
 *  - videoOffsetMs：视频条左端在序列时间上的位置
 *  - viewSpan：屏幕能看到的时间宽度，由滚轮缩放
 *
 * 拖动行为（往右拖 dx，dt = dx / pxPerMs > 0）：
 *  - 拖标尺 / 空白：scrub。playheadT -= dt（视图整体向右滚动浏览）
 *  - 锁定 + 拖任一轨道：等价于拖标尺。两条 clip 看起来都跟着滚（因为 playhead 中心固定，内容在两侧动）
 *  - 解锁 + 拖 GPS 轨道：dataOffset += dt（GPS 条相对其他东西向右移）
 *  - 解锁 + 拖视频轨道：videoOffset += dt（视频条相对其他东西向右移）
 *
 * Playhead 与数据/视频换算：
 *  - GPS 实际时刻 = dataStartT + (playheadT - dataOffsetMs)
 *  - 视频秒数     = (playheadT - videoOffsetMs) / 1000
 */

const VIEW_SPAN_MIN = 5 * 1000          // 5 秒（最大放大）
const VIEW_SPAN_MAX = 15 * 60 * 1000     // 15 分钟（最大缩小）
const VIEW_SPAN_DEFAULT = 30 * 1000      // 30 秒

export default function Timeline({
  onPause,
  dataStartT, dataEndT, samples, outputRange, relativeTime,
  dataOffsetMs, onDataOffsetChange,
  videoOffsetMs, onVideoOffsetChange,
  videoDuration,
  playheadT, onPlayheadChange,
  currentSample, videoName, strip,
  locked, onToggleLock,
  laps, onJumpToLap, editingGate = false,
  onAutoSync, syncing,
  exportRangeSelection,
  onExportRangeChange,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [containerW, setContainerW] = useState(0)
  const [viewSpan, setViewSpan] = useState(VIEW_SPAN_DEFAULT)

  const dataDuration = dataEndT - dataStartT
  // 记住各自素材内的时间，拖动轨道或缩放时不改打点位置。
  const [gpsMark, setGpsMark] = useState<number | null>(null)
  const [videoMark, setVideoMark] = useState<number | null>(null)
  const manual = !locked && videoDuration > 0
  const gpsAt = gpsMark == null ? null : dataOffsetMs + gpsMark
  const videoAt = videoMark == null ? null : videoOffsetMs + videoMark
  const gap = gpsAt == null || videoAt == null ? null : videoAt - gpsAt
  const aligned = gap != null && Math.abs(gap) < 0.5

  function alignMarks() {
    if (videoAt == null || gpsMark == null) return
    onPause()
    onDataOffsetChange(videoAt - gpsMark)
    onPlayheadChange(videoAt)
  }

  // 边界：playhead 不能拖到所有内容之外
  const fullStart = Math.min(dataOffsetMs, videoOffsetMs)
  const fullEnd = Math.max(dataOffsetMs + dataDuration, videoOffsetMs + videoDuration * 1000)

  // 视图：playhead 始终在屏幕中央
  const visibleStart = playheadT - viewSpan / 2
  const pxPerMs = containerW > 0 ? containerW / viewSpan : 1
  const tToX = (t: number) => (t - visibleStart) * pxPerMs

  // 容器尺寸监听
  useEffect(() => {
    if (!containerRef.current) return
    const ro = new ResizeObserver((entries) => {
      setContainerW(entries[0].contentRect.width)
    })
    ro.observe(containerRef.current)
    return () => ro.disconnect()
  }, [])

  // 拖动状态
  const [drag, setDrag] = useState<DragState | null>(null)

  function startDrag(e: React.MouseEvent, target: DragTarget) {
    e.preventDefault()
    e.stopPropagation()
    if (manual) onPause()
    setDrag({
      target,
      startX: e.clientX,
      startPlayhead: playheadT,
      startVideoOffset: videoOffsetMs,
      startDataOffset: dataOffsetMs,
    })
  }

  useEffect(() => {
    if (!drag) return
    function onMove(e: MouseEvent) {
      if (!drag) return
      const dx = e.clientX - drag.startX
      const dt = dx * viewSpan / (containerRef.current?.getBoundingClientRect().width || containerW || 1)
      switch (drag.target) {
        case 'ruler': {
          // 播放头在屏幕中央固定，"内容向右滚 dx" 等价于 playheadT 减 dt
          onPlayheadChange(clamp(drag.startPlayhead - dt, fullStart, fullEnd))
          break
        }
        case 'data': {
          if (locked) {
            // 锁定：等价于拖标尺，两条 clip 一起跟着滚
            onPlayheadChange(clamp(drag.startPlayhead - dt, fullStart, fullEnd))
          } else {
            // 解锁：只 GPS 条单独移动
            onDataOffsetChange(drag.startDataOffset + dt)
          }
          break
        }
        case 'video': {
          if (locked) {
            onPlayheadChange(clamp(drag.startPlayhead - dt, fullStart, fullEnd))
          } else {
            onVideoOffsetChange(drag.startVideoOffset + dt)
          }
          break
        }
      }
    }
    function onUp() { setDrag(null) }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
  }, [drag, viewSpan, containerW, fullStart, fullEnd, onPlayheadChange, onVideoOffsetChange, onDataOffsetChange, locked])

  // 使用非被动监听，缩放时不会连带滚动页面。
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      const factor = event.deltaY > 0 ? 1.18 : 0.85
      setViewSpan(s => clamp(s * factor, VIEW_SPAN_MIN, VIEW_SPAN_MAX))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  // 速度缩略图（在 GPS 条内部画速度曲线）
  const speedThumbnail = useMemo(
    () => buildSpeedThumbnail(samples, Math.min(12000,Math.max(800,Math.ceil(dataDuration*pxPerMs/5)))),
    [samples,dataDuration,pxPerMs]
  )

  // 渲染坐标
  const [hover,setHover]=useState<number|null>(null)
  const playheadX = containerW / 2
  const dataLeft = tToX(dataOffsetMs)
  const dataRight = tToX(dataOffsetMs + dataDuration)
  const videoLeft = tToX(videoOffsetMs)
  const videoRight = tToX(videoOffsetMs + videoDuration * 1000)

  // 时间标尺：相对时间（mm:ss），相对于 dataOffsetMs（GPS 起点）
  const ticks = useMemo(
    () => buildRelativeTicks(visibleStart - dataOffsetMs, viewSpan),
    [visibleStart, viewSpan, dataOffsetMs]
  )

  const activeLapNum = currentSample?.lapNum ?? null
  const gpsT = dataStartT + playheadT - dataOffsetMs
  const currentLap = laps.find(l => l.lapNum === activeLapNum)
  const currentDistance = currentLap ? measureLapDistance(samples, currentLap.startT, currentLap.endT, gpsT) : null
  const lapDistances = useMemo(() => new Map(laps.map((lap) => [lap.lapNum, {
    meters: measureLapDistance(samples, lap.startT, lap.endT)?.meters,
    complete: editingGate || hasFinish(laps, lap, samples[0]?.t),
  }])), [laps, samples, editingGate])
  // Anchor thumbnails to media time, not to the moving playhead.
  const step = viewSpan / 1000 / Math.max(1,Math.min(28,Math.floor(containerW/84)))
  const startCell = Math.max(0,Math.floor((visibleStart-videoOffsetMs)/1000/step))
  const cells = useMemo(()=>Array.from({length:Math.min(30,Math.ceil(containerW/(step*1000*pxPerMs))+2)},(_,i)=>Number(((startCell+i)*step).toFixed(3))).filter(t=>t<videoDuration),[startCell,step,videoDuration,containerW,pxPerMs])
  useEffect(()=>{
    const timer=setTimeout(()=>strip.request(cells),100)
    return ()=>clearTimeout(timer)
  },[cells,strip.request])
  useEffect(()=>()=>strip.request([]),[strip.request])
  const inspect = hover==null ? null : visibleStart+hover/pxPerMs
  const gps = inspect==null ? null : dataStartT+inspect-dataOffsetMs
  const reading = gps!=null && gps>=dataStartT && gps<=dataEndT ? interpolateSampleAt(samples,gps) : null
  const sec = inspect==null ? -1 : (inspect-videoOffsetMs)/1000
  const hoverTime = sec>=0 && sec<videoDuration ? Math.floor(sec*10)/10 : null
  useEffect(()=>{
    if (hoverTime==null || drag) return
    const timer=setTimeout(()=>strip.request([hoverTime,...cells]),180)
    return ()=>clearTimeout(timer)
  },[hoverTime,drag,cells,strip.request])
  const still = hoverTime==null ? undefined : strip.frames.get(hoverTime) ?? strip.frames.get(Number((Math.floor(sec/step)*step).toFixed(3)))
  const offsetSec = (videoOffsetMs - dataOffsetMs) / 1000

  return (
    <div className="bg-[#1A1A1A] rounded-lg overflow-hidden border border-[#303030] h-full flex flex-col">
      {/* 顶部读数栏 */}
      <div className="flex items-center justify-between px-3 py-2 bg-[#222] border-b border-[#303030]" data-manual={manual}>
        <div className="flex items-center gap-4 text-xs">
          <span className="text-slate-400">视频轨偏移</span>
          <span className="font-mono text-blue-300" title="视频条相对 GPS 条的偏移（解锁时拖动可调）">
            {offsetSec >= 0 ? '+' : ''}{offsetSec.toFixed(manual ? 3 : 2)} s
          </span>
          <span className="text-slate-400 ml-4">当前</span>
          {currentDistance && (
            <span className="font-mono text-emerald-300" title="本圈从起跑线到当前播放位置的 GPS 行车线累计距离，仅在界面显示">
              圈内已行驶 {currentDistance.travelledMeters.toFixed(1)} 米
            </span>
          )}
          <span className="font-mono text-blue-300" title="GPS 实际时刻">
            {relativeTime ? lapClock(gpsT / 1000) : formatAbs(gpsT)}
          </span>
          {currentSample && (
            <>
              <span className="text-slate-300">·</span>
              <span className="font-mono text-slate-200">{currentSample.speed.toFixed(1)} km/h</span>
              {currentSample.lapNum != null && (
                <span className="font-mono text-slate-400">· L{currentSample.lapNum}</span>
              )}
            </>
          )}
        </div>
        <div className="flex items-center gap-2 text-xs">
          {manual && gap != null && <>
            <span className="sync-gap" data-aligned={aligned}>
              {aligned ? '✓ 已对齐' : '相差 ' + (Math.abs(gap) / 1000).toFixed(3) + ' s'}
            </span>
            {!aligned && <button type="button" onClick={alignMarks} title="移动 GPS 轨道，跳到两个关键帧重合的位置">对齐两点</button>}
          </>}
          {onAutoSync && (
            <button
              onClick={onAutoSync}
              disabled={syncing}
              className="px-2.5 py-1 rounded flex items-center gap-1.5 bg-primary text-white hover:brightness-110 disabled:opacity-50 disabled:cursor-wait transition"
              title="恢复 RaceHUD 保存的时间偏移，或用原片加速度匹配 GPS 日志"
            >
              <SyncIcon spinning={syncing} /> {syncing ? '对齐中…' : '智能对齐'}
            </button>
          )}
          <button
            onClick={onToggleLock}
            disabled={editingGate}
            className={`px-2.5 py-1 rounded flex items-center gap-1.5 transition ${
              locked
                ? 'bg-slate-700 text-slate-200 hover:bg-slate-600'
                : 'bg-orange-500 text-white hover:bg-orange-400'
            }`}
            title={locked ? '点击解锁，可分别给 GPS 和视频打点或拖动轨道' : '锁定当前偏移，隐藏关键帧'}
          >
            {locked ? <><LockIcon /> 已锁定</> : <><UnlockIcon /> {manual ? '完成对齐' : '调整对齐'}</>}
          </button>
          <button
            onClick={() => setViewSpan(VIEW_SPAN_DEFAULT)}
            className="px-2.5 py-1 rounded bg-slate-700 hover:bg-slate-600"
            title="重置缩放"
          >
            {(viewSpan / 1000).toFixed(0)}s
          </button>
        </div>
      </div>

      {/* 时间轴主体 */}
      <div
        ref={containerRef}
        onMouseMove={e=>setHover(e.clientX-e.currentTarget.getBoundingClientRect().left)}
        onMouseLeave={()=>setHover(null)}
        className="relative select-none flex-1 min-h-[140px]"
      >
        {containerW > 0 && (
          <>
            {/* 标尺 — 点击 / 拖动 = scrub playhead */}
            <div
              aria-label="时间标尺" className="absolute top-0 left-0 right-0 h-7 bg-[#181818] cursor-ew-resize"
              onMouseDown={(e) => {
                if (manual) onPause()
                // 点标尺直接跳到该时间
                const rect = e.currentTarget.getBoundingClientRect()
                const x = e.clientX - rect.left
                const targetT = clamp(visibleStart + x * viewSpan / rect.width, fullStart, fullEnd)
                onPlayheadChange(targetT)
                // 接下去再支持继续拖
                setDrag({
                  target: 'ruler',
                  startX: e.clientX,
                  startPlayhead: targetT,
                  startVideoOffset: videoOffsetMs,
                  startDataOffset: dataOffsetMs,
                })
                e.preventDefault()
              }}
            >
              {ticks.map((tick) => (
                <div
                  key={tick.t}
                  className="absolute top-0 h-full"
                  style={{ left: tToX(tick.t + dataOffsetMs),visibility:Math.abs(tToX(tick.t+dataOffsetMs)-playheadX)<60?'hidden':'visible' }}
                >
                  <div className="absolute top-3 h-2 w-px bg-slate-500" />
                  <span className="absolute top-0.5 left-1 text-[10px] text-slate-400 font-mono whitespace-nowrap">
                    {tick.label}
                  </span>
                </div>
              ))}
            </div>

            {/* 数据轨道 */}
            <Track
              y={36}
              label={manual ? '' : 'GPS'}
              left={dataLeft}
              right={dataRight}
              color="bg-emerald-500/10"
              border="border-emerald-400/40"
              labelColor="text-emerald-200"
              dragging={drag?.target === 'data'}
              onMouseDown={(e) => startDrag(e, 'data')}
            >
              {laps.map(l=>{
                const x=(l.startT-dataStartT)*pxPerMs
                if(l.lapNum<1 || x+dataLeft>containerW || x+dataLeft+(l.endT-l.startT)*pxPerMs<0)return null
                return <div key={l.lapNum} className="lap-band" data-best={l.isBest} style={{left:x,width:(l.endT-l.startT)*pxPerMs,backgroundColor:l.isBest?'#b744ff36':l.lapNum%2?'#ffffff09':'transparent'}}/>
              })}
              <SpeedThumbnail points={speedThumbnail} widthPx={dataDuration * pxPerMs} />
            </Track>

            {/* 视频轨道 */}
            {videoDuration > 0 && (
              <>
                <Track
                  y={88}
                  label={manual ? '' : videoName ? `视频 · ${truncate(videoName, 30)}` : '视频'}
                  left={videoLeft}
                  right={videoRight}
                  color={locked ? 'bg-blue-400/15' : 'bg-blue-400/30'}
                  border={locked ? 'border-blue-400/40' : 'border-cyan-400'}
                  labelColor="text-blue-100"
                  dragging={drag?.target === 'video'}
                  onMouseDown={(e) => startDrag(e, 'video')}
                >
                  {cells.map(t=>strip.frames.get(t) && <img key={t} className="film-cell" alt="" draggable={false} src={strip.frames.get(t)} style={{left:t*1000*pxPerMs,width:step*1000*pxPerMs+1}} />)}
                </Track>
                
                {outputRange && exportRangeSelection?.mode !== 'full' && (
                  <div className="absolute pointer-events-none border-2 border-blue-300 bg-blue-500/20 rounded"
                    style={{ top: 86, left: tToX(videoOffsetMs + outputRange.startSec * 1000),
                      width: (outputRange.endSec - outputRange.startSec) * 1000 * pxPerMs, height: 46 }} />
                )}
              </>
            )}

            {manual && <>
              <SyncMarker track="GPS" top={36} offset={dataOffsetMs} duration={dataDuration}
                mark={gpsMark} setMark={setGpsMark} target={videoAt} aligned={aligned}
                x={gpsAt == null ? null : tToX(gpsAt)} width={containerW}
                playhead={playheadT} pxPerMs={pxPerMs} onPause={onPause} onMove={onDataOffsetChange} />
              <SyncMarker track="视频" top={88} offset={videoOffsetMs} duration={videoDuration * 1000}
                mark={videoMark} setMark={setVideoMark} target={gpsAt} aligned={aligned}
                x={videoAt == null ? null : tToX(videoAt)} width={containerW}
                playhead={playheadT} pxPerMs={pxPerMs} onPause={onPause} onMove={onVideoOffsetChange} />
            </>}
            {hover!=null && !drag && inspect!=null && (reading || still) &&
              <div className="inspect-time" style={{left:Math.max(0,Math.min(hover+160>containerW?hover-156:hover+10,containerW-148))}}>
                {still && <img src={still} alt="当前时间段缩略图"/>}
                <strong>{lapClock(sec>=0 && sec<videoDuration ? sec : (inspect-dataOffsetMs)/1000)}</strong>
                {reading && <span>{!editingGate && reading.lapNum ? '第 '+reading.lapNum+' 圈 · ':''}{reading.speed.toFixed(1)} km/h</span>}
              </div>}
            <span className="head-time" style={{left:playheadX}}>{lapClock(videoDuration ? (playheadT-videoOffsetMs)/1000 : (playheadT-dataOffsetMs)/1000)}</span>
            {/* 中央 Playhead — 永远固定在屏幕中央 */}
            <div
              className="absolute top-0 bottom-0 pointer-events-none"
              style={{ left: playheadX - 1, width: 2 }}
            >
              <div className="absolute inset-0 bg-white/90" />
            </div>
            {/* Playhead 顶部高亮块（在标尺位置） */}
            <div
              className="absolute pointer-events-none bg-white"
              style={{ left: playheadX - 6, top: 0, width: 12, height: 12, clipPath: 'polygon(0 0,100% 0,100% 50%,50% 100%,0 50%)' }}
            />
          </>
        )}
      </div>

      {/* 圈分段条（最底下） */}
      {laps.length > 0 && (
        <LapChips
          laps={laps}
          digits={editingGate ? 3 : 2}
          activeLapNum={activeLapNum}
          onJumpToLap={onJumpToLap}
          exportMode={exportRangeSelection?.mode ?? 'full'}
          distances={lapDistances}
          selectedLapNum={exportRangeSelection?.selectedLapNum}
          onSelectLapForExport={videoDuration > 0 && !editingGate ? (lapNum) => {
            if (onExportRangeChange) {
              onExportRangeChange({
                mode: lapNum == null ? 'full' : 'lap',
                selectedLapNum: lapNum,
              })
            }
          } : undefined}
        />
      )}
    </div>
  )
}

/* ============== 子组件 ============== */

interface TrackProps {
  y: number
  label: string
  left: number
  right: number
  color: string
  border: string
  labelColor: string
  dragging?: boolean
  onMouseDown: (e: React.MouseEvent) => void
  children?: React.ReactNode
}

function Track({ y, label, left, right, color, border, labelColor, dragging, onMouseDown, children }: TrackProps) {
  const width = Math.max(0, right - left)
  return (
    <div
      className={`absolute h-12 rounded border ${color} ${border} overflow-hidden ${
        dragging ? 'cursor-grabbing ring-2 ring-cyan-400' : 'cursor-grab hover:ring-1 hover:ring-cyan-500/60'
      }`}
      style={{ top: y, left, width }}
      onMouseDown={onMouseDown}
    >
      {label && <span style={{ left: Math.max(0, -left) + 8 }}
        className={`absolute z-[1] top-1 rounded bg-black/70 px-1.5 py-0.5 text-[11px] font-semibold ${labelColor} pointer-events-none whitespace-nowrap`}>
        {label}
      </span>}
      {children}
    </div>
  )
}

const SpeedThumbnail = memo(function SpeedThumbnail({ points, widthPx }: {
  points: { t: number; v: number }[]
  widthPx: number
}) {
  if (points.length < 2) return null
  const dataT0 = points[0].t
  const dataT1 = points[points.length - 1].t
  const dataSpan = dataT1 - dataT0 || 1
  const maxV = Math.max(...points.map(p => p.v), 1)
  const path = points.map((p, i) => {
    const ratio = (p.t - dataT0) / dataSpan
    const x = ratio * widthPx
    const y = 44 - (p.v / maxV) * 36
    return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`
  }).join(' ')
  return (
    <svg className="absolute inset-0 w-full h-full pointer-events-none">
      <defs><linearGradient id="speed-wash" x2="0" y2="1"><stop stopColor="#46dfbd" stopOpacity=".48"/><stop offset="1" stopColor="#46dfbd" stopOpacity=".03"/></linearGradient></defs>
      <path d={path+' L'+widthPx+',46 L0,46Z'} fill="url(#speed-wash)"/>
      <path d={path} fill="none" stroke="#54e9c1" strokeWidth={1.2} opacity={0.85} />
    </svg>
  )
})

/** 圈分段：All Laps + 每一圈带 delta 徽章 + 导出选择 */
function LapChips({ laps, activeLapNum, onJumpToLap, exportMode, selectedLapNum, onSelectLapForExport, distances, digits }: {
  digits: number
  laps: LapInfo[]
  activeLapNum: number | null
  onJumpToLap: (lap: LapInfo | null) => void
  exportMode?: 'full' | 'lap' | 'custom'
  selectedLapNum?: number
  distances: Map<number, { meters?: number; complete: boolean }>
  onSelectLapForExport?: (lapNum?: number) => void
}) {
  const validLaps = laps.filter(l => l.lapNum > 0)
  const bestLap = validLaps.find(l => l.isBest)

  return (
    <div className="flex items-stretch gap-2 px-2 py-2 overflow-x-auto bg-[#1A1A1A] border-t border-[#303030]">
      <button
        onClick={() => onJumpToLap(null)}
        className={`shrink-0 flex flex-col items-center justify-center min-w-[80px] px-3 py-1.5 rounded text-xs font-bold transition ${
          activeLapNum === null || activeLapNum === 0
            ? 'bg-primary text-white'
            : 'bg-[#2A2A2A] text-slate-300 hover:bg-[#333]'
        }`}
      >
        <span className="text-base leading-none">全部圈</span>
        <span className="font-mono text-[10px] opacity-80 mt-0.5">
          {validLaps.length > 0
            ? formatLap(validLaps.reduce((s, l) => s + l.lapTime, 0))
            : '--'}
        </span>
      </button>
      {validLaps.map(lap => {
        const isActive = lap.lapNum === activeLapNum
        const isSelectedForExport = exportMode === 'lap' && selectedLapNum === lap.lapNum
        const delta = distances.get(lap.lapNum)?.complete && bestLap && !lap.isBest ? lap.lapTime - bestLap.lapTime : 0
        return (
          <div key={lap.lapNum} className="lap-choice" data-best={lap.isBest}><button aria-current={isActive}
            onClick={() => onJumpToLap(lap)}
            onContextMenu={(e) => {
              // 右键选择/取消选择该圈用于导出
              if (!onSelectLapForExport) return
              e.preventDefault()
              onSelectLapForExport(isSelectedForExport ? undefined : lap.lapNum)
            }}
            className={`shrink-0 relative flex flex-col items-center justify-center min-w-[72px] px-3 py-1.5 rounded text-xs transition leading-tight ${
              isActive ? 'text-white' : 'text-slate-300'
            }`}
            title={`第 ${lap.lapNum} 圈 · ${formatLap(lap.lapTime)}${lap.isBest ? ' · 最佳' : ''}\n点击跳转${onSelectLapForExport ? (isSelectedForExport ? ' / 右键取消导出' : ' / 右键选择导出') : ''}`}
          >
            {/* 顶部 delta 徽章 */}
            {lap.isBest && (
              <span className="absolute -top-2 left-1/2 -translate-x-1/2 text-[9px] font-bold px-1.5 py-0.5 rounded-full lap-best">
                BEST
              </span>
            )}
            {!lap.isBest && delta > 0 && (
              <span className="absolute -top-2 left-1/2 -translate-x-1/2 text-[9px] font-bold px-1.5 py-0.5 rounded-full lap-delta">
                +{delta.toFixed(digits)}
              </span>
            )}
            <span className="font-bold text-sm">第 {lap.lapNum} 圈</span>
            <span className="font-mono text-[10px] opacity-80 mt-0.5">{formatLap(lap.lapTime, digits)}</span>
            <span className="font-mono text-[10px] text-emerald-200 mt-1" title="GPS 行车线长度估算，受驾驶走线与定位精度影响；记录段不代表完整一圈">
              {distances.get(lap.lapNum)?.meters == null ? '距离未知' : `${distances.get(lap.lapNum)?.complete ? '约' : '已记录'} ${distances.get(lap.lapNum)!.meters!.toFixed(1)} 米`}
            </span>
          </button>
          {onSelectLapForExport && <button className="pick-lap" aria-pressed={isSelectedForExport} title={'选择第 ' + lap.lapNum + ' 圈导出'}
            onClick={() => onSelectLapForExport?.(isSelectedForExport ? undefined : lap.lapNum)}>
            {isSelectedForExport ? '已选' : '导出'}
          </button>}</div>
        )
      })}
    </div>
  )
}

const formatLap = lapClock

function SyncIcon({ spinning }: { spinning?: boolean }) {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={spinning ? 'animate-spin' : ''}>
      <path d="M21 12a9 9 0 1 1-2.64-6.36" />
      <path d="M21 3v6h-6" />
    </svg>
  )
}

function LockIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="11" width="18" height="11" rx="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  )
}

function UnlockIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="11" width="18" height="11" rx="2" />
      <path d="M7 11V7a5 5 0 0 1 9.9-1" />
    </svg>
  )
}

/* ============== 工具 ============== */

type DragTarget = 'video' | 'data' | 'ruler'

interface DragState {
  target: DragTarget
  startX: number
  startPlayhead: number
  startVideoOffset: number
  startDataOffset: number
}

function clamp(v: number, lo: number, hi: number) {
  return v < lo ? lo : v > hi ? hi : v
}

function formatAbs(t: number): string {
  if (!Number.isFinite(t)) return '--:--:--.---'
  const d = new Date(t)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  const ss = String(d.getSeconds()).padStart(2, '0')
  const ms = String(d.getMilliseconds()).padStart(3, '0')
  return `${hh}:${mm}:${ss}.${ms}`
}

function truncate(s: string, n: number) {
  return s.length <= n ? s : s.slice(0, n - 1) + '…'
}

/** 缩略图：把 samples 降采样到 ~bucket 个点 */
function buildSpeedThumbnail(samples: Sample[], bucketCount: number): { t: number; v: number }[] {
  if (samples.length === 0 || bucketCount <= 0) return []
  const step = Math.max(1, Math.floor(samples.length / bucketCount))
  const out: { t: number; v: number }[] = []
  for (let i = 0; i < samples.length; i += step) {
    out.push({ t: samples[i].t, v: samples[i].speed })
  }
  const last = samples[samples.length - 1]
  if (out[out.length-1].t !== last.t) out.push({t:last.t, v:last.speed})
  return out
}

/**
 * 生成相对时间刻度
 * relStart：visibleStart 相对于 dataOffsetMs（=GPS 起点）的偏移 ms
 * span：viewSpan ms
 * 返回的刻度 t 是相对时间 ms（>= 0 时表示 GPS 起点之后的时间，< 0 之前）
 * 标签格式 mm:ss
 */
function buildRelativeTicks(relStart: number, span: number): { t: number; label: string }[] {
  const targetCount = 10
  const candidates = [100, 200, 500, 1000, 2000, 5000, 10000, 30000, 60000, 120000, 300000]
  const ideal = span / targetCount
  const interval = candidates.find(c => c >= ideal) || candidates[candidates.length - 1]
  const relEnd = relStart + span
  const first = Math.ceil(relStart / interval) * interval
  const ticks: { t: number; label: string }[] = []
  for (let t = first; t <= relEnd; t += interval) {
    ticks.push({ t, label: formatRelative(t, interval) })
  }
  return ticks
}

function formatRelative(ms: number, interval: number): string {
  const sign = ms < 0 ? '-' : ''
  const abs = Math.abs(ms)
  const totalSec = Math.floor(abs / 1000)
  const m = Math.floor(totalSec / 60)
  const s = totalSec % 60
  if (interval >= 1000) {
    return `${sign}${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  }
  const sec = (abs / 1000).toFixed(1)
  return `${sign}${sec}s`
}

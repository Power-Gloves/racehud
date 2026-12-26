import { ModeHeader } from './components/ModeHeader'
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useFilmstrip } from './components/filmstrip'
import { isGpsPair, selectMedia, videoObjectUrl } from './telemetry/media'
import { lapSeekTime } from './telemetry/time'
import { nearestCrossing, previewGate } from './telemetry/prepare'
import { interpolateSampleAt } from './telemetry/laps'
import type { GateEdit } from './components/GatePicker'
import type { VideoFile, Sample } from './types'
import { Icon } from './mailang/Instruments'
import { StageActivity } from './components/StageActivity'
import TrackLoading from './components/TrackLoading'
import { usePageTransition } from './components/PageTransition'
import PreviewStage from './components/PreviewStage'
import Timeline from './components/Timeline'
import LibraryPanel from './components/LibraryPanel'
import SettingsPanel, { useDefaultSettings } from './components/SettingsPanel'
import HudCanvas from './components/HudCanvas'
import ChangelogModal from './components/ChangelogModal'
const GpsCompare = lazy(() => import('./mailang/GpsCompare'))
const Studio = lazy(() => import('./mailang/Studio'))
const LapCompare = lazy(() => import('./components/LapCompare'))
import { createSession, hasFinish } from './telemetry/session'
import { exportPlan } from './export/plan'
import { downloadFile } from './export/download'
import { useVideoSave } from './components/VideoSave'
import { videoVbo } from './export/vbo'
import './workspace.css'
import './refresh.css'
import { HUD_W, HUD_H } from './themes/layout'
import { DEFAULT_THEME_ID, getTheme, type HudFrame } from './themes'
import { autoSync, readVideoGps, parseTelemetryFile, type AutoSyncResult } from './telemetry'
import { useTelemetry } from './hooks/useTelemetry'
import { usePairing } from './hooks/usePairing'
import { createStartLightsCue } from './themes/startLights'
import { getComparableLaps } from './telemetry/lapCompare'

const VERSION = 'v3.1.6'

export default function App() {
  const navigate = usePageTransition()
  const { data, finishLine, gateSource, fileLine, autoLapPos, loadData, updateGate, unloadData } = useTelemetry()
  const [error, setError] = useState<string | null>(null)
  const [video, setVideo] = useState<VideoFile | null>(null)
  const [videoMeta, setVideoMeta] = useState<{ duration: number; width: number; height: number } | null>(null)
  const [videoCurrentTime, setVideoCurrentTime] = useState(0)
  const videoRef = useRef<HTMLVideoElement>(null)
  const [gateEdit, setGateEdit] = useState<GateEdit | null>(null)

  const { videoOffsetMs, setVideoOffsetMs, dataOffsetMs, setDataOffsetMs, playheadT, setPlayheadT,
    locked, setLocked, syncing, setSyncing, syncMsg, setSyncMsg, syncGeneration, syncAbortRef, resetPair } = usePairing()
  const [rotation, setRotation] = useState(0)
  const [libraryVisible, setLibraryVisible] = useState(true)
  const [phase, setPhase] = useState('')
  const [loading, setLoading] = useState(false)
  const [themeId, setThemeId] = useState<string>(DEFAULT_THEME_ID)
  const [settings, setSettings] = useDefaultSettings()
  
  // 导出范围选择（用于Timeline可视化交互）
  const exportRangeSelection = {
    mode: settings.exportMode,
    selectedLapNum: settings.selectedLap,
    customStartSec: settings.customStart,
    customEndSec: settings.customEnd,
  }
  const [log, setLog] = useState<File | null>(null)
  const picker = useRef<HTMLInputElement>(null)
  const mediaGeneration = useRef(0)
  const [readProgress,setReadProgress] = useState<number>()
  const task = loading ? (log ? '正在导入 GPS 日志' : '正在读取视频定位')
    : syncing ? (readProgress === 1 ? '正在匹配时间轴' : '正在智能对齐') : undefined
  useEffect(()=>{
    if (!syncMsg || syncing || loading) return
    const timeout = setTimeout(()=>setSyncMsg(null),syncMsg.startsWith('✓') ? 2400 : 6500)
    return ()=>clearTimeout(timeout)
  },[syncMsg,syncing,loading,setSyncMsg])
  const theme = useMemo(() => getTheme(themeId), [themeId])

  const [dragHover, setDragHover] = useState(false)

  // 导出状态
  const [exporting, setExporting] = useState(false)
  const { saveVideo, saveDialog } = useVideoSave()
  const [exportProgress, setExportProgress] = useState(0)
  const exportAbortRef = useRef<AbortController | null>(null)

  // 更新说明弹窗状态
  const [showChangelog, setShowChangelog] = useState(false)
  const [studio, setStudio] = useState(() => ['#mailang-local', '#tracks'].includes(location.hash))
  const [entryTime, setEntryTime] = useState<number>()
  const [compareOnEntry, setCompareOnEntry] = useState(false)
  const [compareFiles, setCompareFiles] = useState<File[]>()
  function openGpsCompare(files: File[] = []) {
    videoRef.current?.pause()
    setDragHover(false)
    navigate('compare', () => {
      setStudio(false)
      setCompareFiles(files)
    })
  }
  const workspace = useRef<HTMLDivElement>(null)
  function openStudio(compare = false) {
    setCompareOnEntry(compare)
    const player = videoRef.current
    player?.pause()
    setEntryTime(video && player ? player.currentTime : undefined)
    navigate(compare ? 'compare' : 'track', () => {
      setCompareFiles(undefined)
      setShowLapCompare(false)
      setStudio(true)
    })
  }
  const [showLapCompare, setShowLapCompare] = useState(false)

  useEffect(() => {
    workspace.current?.toggleAttribute('inert', studio || !!compareFiles || showLapCompare)
  }, [studio, compareFiles, showLapCompare])

  const strip = useFilmstrip(video?.file, exporting || syncing || loading || studio || !!compareFiles || showLapCompare)
  function exportVbo() {
    if (!video || log || !gateSource || busy) return
    setError(null)
    try {
      const filename = video.name.replace(/\.[^.]+$/, '') + '.vbo'
      const text = videoVbo(gateSource.raw)
      downloadFile(new Blob([text], { type: 'application/octet-stream' }), filename)
      setSyncMsg('已生成 VBO · ' + filename)
    } catch (err) {
      setError(err instanceof Error ? err.message : '无法导出 VBO')
    }
  }
  async function handleExport() {
    if (!video || !data || !videoMeta || !plan || exporting || syncing || loading) return
    const { startSec, endSec, name, outputWidth, outputHeight } = plan
    const filename = 'racehud_' + name + Date.now() + '.mp4'
    setError(null)
    setPhase('选择位置')
    setExporting(true)
    setExportProgress(0)
    videoRef.current?.pause()
    setSyncMsg(null)
    const abort = new AbortController()
    exportAbortRef.current = abort
    
    try {
      const picker = (window as Window & { showSaveFilePicker?: (options: unknown) => Promise<FileSystemFileHandle> }).showSaveFilePicker
      const destination = picker ? await picker.call(window, {
        suggestedName: filename,
        types: [{ description: 'MP4 视频', accept: { 'video/mp4': ['.mp4'] } }],
      }) : undefined
      const { exportVideo, releaseExport } = await import('./export/exporter')
      setPhase('正在编码')
      const blob = await exportVideo({
        embedGps: settings.embedGps,
        destination,
        videoFile: video.file,
        videoOffsetMs,
        dataOffsetMs,
        data,
        finishLine: finishLine ?? undefined,
        unit: settings.unit,
        theme,
        startLights,
        range: {
          startSec, endSec,
          filename,
        },
        rotation, onPhase: setPhase,
        outputWidth,
        outputHeight,
        signal: abort.signal,
        onProgress: setExportProgress,
      })
      if (destination) setSyncMsg('✓ 视频已保存')
      else if (abort.signal.aborted) {
        await releaseExport(blob)
        setSyncMsg('已取消导出')
      } else setSyncMsg(saveVideo(blob, filename, releaseExport))
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e)
      if (msg.includes('取消') || (e instanceof DOMException && e.name === 'AbortError')) setSyncMsg('已取消导出')
      else setSyncMsg(`导出失败：${msg}`)
    } finally {
      setExporting(false)
      setExportProgress(0)
      exportAbortRef.current = null
    }
  }

  function cancelExport() {
    exportAbortRef.current?.abort()
  }

  /**
   * 自动对齐：提取视频内嵌加速度，与 GPS 数据加速度互相关求时间偏移，
   * 据此调整 videoOffsetMs（保持 dataOffsetMs 不动）。
   */
  async function syncPair(file: File, samples: Sample[], origin: number, importing = false) {
    const request = ++syncGeneration.current
    const syncAbort = new AbortController()
    syncAbortRef.current = syncAbort
    setSyncing(true)
    setError(null)
    setReadProgress(undefined)
    setSyncMsg(null)
    try {
      const res: AutoSyncResult | null = await autoSync(
        file,
        samples,
        (r) => { if (request === syncGeneration.current) setReadProgress(r) },
        syncAbort.signal,
      )
      if (request !== syncGeneration.current) return
      if (!res) {
        setSyncMsg('未找到内嵌 GPS 或相机运动数据，请手动对齐')
        return
      }
      // lagSeconds 含义：data 索引 i 对应 video 索引 i+lag → video 时间 = data 时间 + lag
      // 时间轴换算：视频秒 = (playheadT - videoOffsetMs)/1000；GPS = startTime+(playheadT-dataOffsetMs)
      // 要让 video 比 data 晚 lag 秒：videoOffsetMs = dataOffsetMs - lag*1000
      if (!('saved' in res) && (res.confidence < 0.1 || res.score < 0.3)) {
        setSyncMsg('对齐信号不可靠，已保留原偏移，请手动对齐'); return
      }
      const newVideoOffset = origin - res.lagSeconds * 1000
      setVideoOffsetMs(newVideoOffset)
      setLocked(true)
      // 视频早于日志开录时，首次定位到 GPS 首点。手动重试保留当前画面。
      const player = videoRef.current
      if (importing && player && player.currentTime < res.lagSeconds) {
        player.currentTime = res.lagSeconds
        setVideoCurrentTime(res.lagSeconds)
      }
      if ('saved' in res) {
        setSyncMsg('✓ 已恢复 RaceHUD 时间偏移 ' + (-res.lagSeconds).toFixed(3) + ' s')
        return
      }
      const conf = (res.confidence * 100).toFixed(0)
      setSyncMsg(`✓ 已对齐 · 视频轨 ${(-res.lagSeconds).toFixed(2)} s · 置信度 ${conf}%`)
    } catch (e: unknown) {
      if (request !== syncGeneration.current) return
      setSyncMsg(`对齐失败：${e instanceof Error ? e.message : String(e)}`)
    } finally {
      if (request === syncGeneration.current) { setSyncing(false); syncAbortRef.current = null }
    }
  }

  function resetOptions() {
    setSettings(prev => ({ ...prev, exportMode: 'full', selectedLap: undefined, customStart: undefined, customEnd: undefined }))
    setError(null)
  }

  // 视频播放时 → 同步 playhead（视频秒数 = playheadT - videoOffset）
  useEffect(() => {
    if (!video) return
    setPlayheadT(videoOffsetMs + videoCurrentTime * 1000)
  }, [videoCurrentTime, videoOffsetMs, video])

  useEffect(() => {
    return () => { if (video?.url) URL.revokeObjectURL(video.url) }
  }, [video])

  // 只在播放时订阅时钟，暂停和换片即释放。
  useEffect(() => {
    const el = videoRef.current
    if (!video || !el) return
    let id = 0
    const stop = () => cancelAnimationFrame(id)
    const tick = () => {
      if (el.paused || el.ended) return
      setVideoCurrentTime(el.currentTime)
      id = requestAnimationFrame(tick)
    }
    const start = () => { stop(); tick() }
    el.addEventListener('play', start)
    el.addEventListener('pause', stop)
    start()
    return () => {
      stop()
      el.removeEventListener('play', start)
      el.removeEventListener('pause', stop)
    }
  }, [video])

  // 用户拖 playhead → 反向跳转视频
  function onPlayheadChange(t: number) {
    if (!videoRef.current || !videoMeta) { setPlayheadT(t); return }
    const target = (t - videoOffsetMs) / 1000
    const clamped = Math.max(0, Math.min(videoMeta.duration, target))
    setPlayheadT(videoOffsetMs + clamped * 1000)
    if (Math.abs(videoRef.current.currentTime - clamped) > 0.0001) {
      videoRef.current.currentTime = clamped
      setVideoCurrentTime(clamped)
    }
  }

  // 解锁后拖动视频轨时保持标尺位置，只有拖出素材边界才跟随片头或片尾。
  function moveVideo(offset: number) {
    if (!videoMeta || !videoRef.current || exporting || syncing || loading) return
    const time = Math.max(0, Math.min(videoMeta.duration, (playheadT - offset) / 1000))
    setSyncMsg(null)
    setVideoOffsetMs(offset)
    videoRef.current.currentTime = time
    setVideoCurrentTime(time)
    setPlayheadT(offset + time * 1000)
  }

  // 当前 playhead 对应的"GPS 实际时刻"（用 dataStartT 作基准）
  const gpsTimeAtPlayhead = useMemo(() => {
    if (!data) return 0
    return data.meta.startTime + (playheadT - dataOffsetMs)
  }, [data, playheadT, dataOffsetMs])

  const session = useMemo(() => data && createSession(data), [data])
  const preview = gateEdit?.preview
  const state = useMemo(() => {
    if (!preview || !data) return session?.at(gpsTimeAtPlayhead)
    const t = gpsTimeAtPlayhead
    const currentLap = preview.laps.find(l => l.startT <= t && t < l.endT) ?? null
    const sample = t >= data.meta.startTime && t <= data.meta.endTime ? interpolateSampleAt(data.samples, t) : null
    const current = sample && { ...sample, lapNum: currentLap?.lapNum, bestCompare: undefined,
      lapTimeInLap: currentLap ? t - currentLap.startT : undefined }
    return { current, currentLap, bestLap: preview.laps.find(l => l.isBest) ?? null, deltaSource: '',
      laps: preview.laps.map(l => l === currentLap ? { ...l, isCurrent: true } : l) }
  }, [session, gpsTimeAtPlayhead, preview, data])
  const baseLaps = session?.laps ?? []
  const completeLaps = useMemo(() => baseLaps.filter(l => hasFinish(baseLaps, l, data!.samples[0].t)), [baseLaps, data])
  const laps = state?.laps ?? []
  const currentSample = state?.current ?? null
  const currentLap = state?.currentLap ?? null
  const bestLap = state?.bestLap ?? null
  const { plan, rangeError } = useMemo(() => {
    if (!videoMeta || !data || !session) return {}
    try {
      return { plan: exportPlan(settings, session.laps, videoMeta.duration, data.meta.startTime, dataOffsetMs, videoOffsetMs) }
    } catch (e) {
      return { rangeError: (e as Error).message }
    }
  }, [settings, videoMeta, data, session, dataOffsetMs, videoOffsetMs])
  const comparableLaps = useMemo(() => data && videoMeta
    ? getComparableLaps(data.samples, baseLaps, videoMeta.duration, data.meta.startTime, dataOffsetMs, videoOffsetMs)
    : [], [data, baseLaps, videoMeta, dataOffsetMs, videoOffsetMs])
  const busy = exporting || loading || syncing
  const videoCompare = !!video && comparableLaps.length >= 2
  const gpsCompare = !video && !!data && baseLaps.some((lap, i) => lap.lapNum > 0 && i < baseLaps.length - 1)
  const startLights = useMemo(() => data && videoMeta ? createStartLightsCue({
    enabled: settings.startLights ?? true,
    mode: settings.exportMode,
    lap: baseLaps.find(l => l.lapNum === settings.selectedLap),
    bufferBefore: settings.bufferBefore,
    dataStartT: data.meta.startTime,
    dataOffsetMs,
    videoOffsetMs,
    videoDuration: videoMeta.duration,
  }) : undefined, [data, videoMeta, baseLaps, settings.startLights, settings.exportMode, settings.selectedLap, settings.bufferBefore, dataOffsetMs, videoOffsetMs])

  // HUD 帧上下文（喂给主题的 drawHud）
  // 内部画布固定 1920×1080（与 PreviewStage 保持一致）
  const hudFrame: HudFrame | null = useMemo(() => {
    if (!data) return null
    return {
      width: HUD_W,
      height: HUD_H,
      current: currentSample,
      samples: data.samples,
      meta: data.meta,
      playheadT: gpsTimeAtPlayhead,
      laps, bestLap, currentLap,
      finishLine: preview?.finishLine ?? finishLine ?? undefined,
      unit: settings.unit,
      startLights: preview ? undefined : startLights,
    }
  }, [data, currentSample, gpsTimeAtPlayhead, laps, bestLap, currentLap, finishLine, settings.unit, startLights, preview])

  // 一次选择作为一个事务处理，旧视频的异步结果不能覆盖后选的日志。
  async function updateMedia(nextVideo: File | null, nextLog: File | null) {
    if (exporting) return
    setGateEdit(null)
    const request = ++mediaGeneration.current
    const changed = nextVideo !== (video?.file ?? null)
    const keepLog = nextLog && nextLog === log ? data : null
    setShowLapCompare(false)
    resetOptions()
    setLibraryVisible(true)
    setLog(nextLog)
    if (changed) {
      videoRef.current?.pause()
      setVideo(nextVideo ? {
        file: nextVideo, name: nextVideo.name, size: nextVideo.size, url: videoObjectUrl(nextVideo),
      } : null)
      setVideoMeta(null)
      setVideoCurrentTime(0)
      setRotation(0)
    }
    resetPair(keepLog?.meta.startTime ?? 0)
    setLoading(false)
    if (keepLog) {
      if (nextVideo) await syncPair(nextVideo, keepLog.samples, keepLog.meta.startTime, true)
      return
    }
    unloadData()
    if (!nextVideo && !nextLog) return

    setLoading(true)
    setReadProgress(undefined)
    try {
      const raw = nextLog
        ? await parseTelemetryFile(nextLog)
        : await readVideoGps(nextVideo!, ratio => {
            if (request === mediaGeneration.current)
              setReadProgress(ratio)
          })
      if (request !== mediaGeneration.current) return
      if (!raw) {
        setSyncMsg('视频没有可用的 GPS，请添加 DLAP 或 VBO')
        return
      }
      const result = loadData(raw)
      resetPair(raw.meta.startTime)
      if (nextVideo && nextLog) {
        setLoading(false)
        await syncPair(nextVideo, result.data.samples, raw.meta.startTime, true)
        return
      }
      const origin = raw.meta.videoOrigin ?? raw.meta.startTime
      setVideoOffsetMs(origin)
      setPlayheadT(origin + (!changed && nextVideo ? (videoRef.current?.currentTime ?? 0) * 1000 : 0))
      setSyncMsg('✓ 已导入' + (nextLog ? ' GPS 日志' : '视频定位') + (result.lapCount ? ' · ' + result.lapCount + ' 圈' : ''))
    } catch (e) {
      if (request !== mediaGeneration.current) return
      setSyncMsg(null)
      setError(nextLog ? '日志解析失败，请更换或移除文件。' + (e instanceof Error ? e.message : '')
        : '无法读取视频定位信息，可添加 DLAP 或 VBO')
    } finally {
      if (request === mediaGeneration.current) setLoading(false)
    }
  }

  function importFiles(files: FileList) {
    if (exporting) return
    const picked = Array.from(files)
    if (isGpsPair(picked)) {
      if (!busy) openGpsCompare(picked)
      return
    }
    const selection = selectMedia(picked)
    if ('error' in selection) {
      setError(selection.error)
      return
    }
    void updateMedia(selection.video ?? video?.file ?? null, selection.log ?? log)
  }

  function changeGate(position: number | null, useFile = false) {
    updateGate(position, useFile)
    // 重分圈后相同的圈号可能已指向其他区间，需重新选择导出圈。
    setSettings(prev => prev.exportMode === 'lap' ? { ...prev, selectedLap: undefined } : prev)
  }

  function openGate() {
    if (!gateSource || busy) return
    videoRef.current?.pause()
    setSyncMsg(null)
    setGateEdit({ pos: autoLapPos, file: fileLine, originalTime: playheadT,
      preview: previewGate(gateSource.raw, autoLapPos, fileLine, gateSource.prepared) })
  }

  function moveGate(pos: number | null, file: boolean, keepFrame = false) {
    if (!gateSource || !gateEdit) return
    videoRef.current?.pause()
    const { raw, prepared } = gateSource
    const next = previewGate(raw, pos, file, pos === autoLapPos && file === fileLine ? prepared : undefined)
    const start = raw.meta.startTime + videoOffsetMs - dataOffsetMs
    const target = nearestCrossing(next.times, gpsTimeAtPlayhead,
      videoMeta ? start : raw.meta.startTime, videoMeta ? start + videoMeta.duration * 1000 : raw.meta.endTime)
    if (!keepFrame && target != null) {
      onPlayheadChange(lapSeekTime(target, raw.meta.startTime, dataOffsetMs, !!video))
    }
    setGateEdit({ pos, file, preview: next, originalTime: gateEdit.originalTime,
      unavailable: !keepFrame && target == null && next.times.length > 0 })
  }

  function closeGate(apply: boolean) {
    if (!gateEdit) return
    if (apply) changeGate(gateEdit.pos, gateEdit.file)
    else {
      videoRef.current?.pause()
      onPlayheadChange(gateEdit.originalTime)
    }
    setGateEdit(null)
    requestAnimationFrame(() => workspace.current?.querySelector<HTMLButtonElement>('.gate-entry')?.focus({ preventScroll: true }))
  }

  useEffect(() => {
    if (!gateEdit || showChangelog || studio || showLapCompare || compareFiles) return
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape' && !document.fullscreenElement && !e.defaultPrevented) closeGate(false)
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [gateEdit, showChangelog, studio, showLapCompare, compareFiles])

  // 拖拽文件到页面任意位置
  function handleDrop(e: React.DragEvent) {
    e.preventDefault()
    setDragHover(false)
    if (exporting) return
    importFiles(e.dataTransfer.files)
  }

  return (
    <div
      className="fixed inset-0 bg-bg overflow-hidden"
      onDragEnter={(e) => { e.preventDefault(); setDragHover(true) }}
      onDragOver={(e) => { e.preventDefault() }}
      onDragLeave={(e) => { e.preventDefault(); setDragHover(false) }}
      onDrop={handleDrop}
    >
      <div className="workspace" ref={workspace}>
        <section className="work-shell">
          <ModeHeader
            active="work"
            context={<button title="查看更新说明" className="version" onClick={() => setShowChangelog(true)}>{VERSION}</button>}
            track={busy || gateEdit ? undefined : () => openStudio()}
            trackTitle={data ? '赛道复盘' : '打开赛道库'}
            compare={busy || gateEdit ? undefined : () => {
              if (gpsCompare) return openStudio(true)
              if (!videoCompare) return openGpsCompare()
              videoRef.current?.pause()
              navigate('compare', () => setShowLapCompare(true))
            }}
            compareTitle={videoCompare ? '双圈视频对比' : gpsCompare ? '三维双车对比' : '选择 GPS 日志进行对比'}
          >
            <button disabled={exporting} aria-expanded={libraryVisible} onClick={() => setLibraryVisible(visible => !visible)}><Icon name="folder" />素材管理</button>
          </ModeHeader>
          <div className="work-body">
            <div className="work-grid">
              <div className="work-media" hidden={!libraryVisible}>
                <fieldset disabled={exporting} className="h-full"><LibraryPanel
                  data={data}
                  video={video}
                  log={log}
                  exportVbo={video && !log && data && !loading ? exportVbo : undefined}
                  loading={loading}
                  error={error}
                  info={strip.info} meta={videoMeta} laps={preview?.laps ?? completeLaps}
                  picker={picker}
                  onFiles={importFiles}
                  removeVideo={() => void updateMedia(null, log)}
                  removeLog={() => void updateMedia(video?.file ?? null, null)}
                /></fieldset>
              </div>
              {/* 中：预览舞台 */}
              <div className="min-w-0 min-h-0">
                <PreviewStage
                  ref={videoRef}
                  activity={<StageActivity task={task} progress={syncing && readProgress===1 ? undefined : readProgress}
                    message={syncMsg} error={error} dismiss={()=>{setError(null);setSyncMsg(null)}}/>}
                  rotation={rotation} onRotate={() => setRotation(r => (r + 90) % 360)}
                  sourceLabel={data && !currentSample ? '当前时间无 GPS' : state?.deltaSource}
                  disabled={exporting}
                  video={video}
                  videoMeta={videoMeta}
                  currentTime={videoCurrentTime}
                  onLoaded={setVideoMeta}
                  onTimeUpdate={setVideoCurrentTime}
                  hasData={!!data}
                  onPick={() => picker.current?.click()}
                  onReplay={loading || syncing || gateEdit ? undefined : () => openStudio()}
                  hudOverlay={hudFrame ? <HudCanvas theme={theme} frame={hudFrame} designWidth={HUD_W} designHeight={HUD_H} /> : null}
                />
              </div>

              {/* 右：设置 */}
              <div className="min-w-0 min-h-0">
                <SettingsPanel
                  seconds={plan && plan.endSec - plan.startSec}
                  phase={phase}
                  rangeLabel={rangeError ?? (plan ? (plan.partial ? '片段 · ' : '') + plan.startSec.toFixed(2) + ' – ' + plan.endSec.toFixed(2) + ' 秒' : undefined)}
                  gate={gateSource && {
                    source: gateSource, time: gpsTimeAtPlayhead,
                    disabled: busy, edit: gateEdit, open: openGate, update: moveGate, close: closeGate,
                  }}
                  settings={settings}
                  onChange={setSettings}
                  onExport={handleExport}
                  exportEnabled={!!plan && !loading && !syncing && !exporting}
                  exporting={exporting}
                  exportProgress={exportProgress}
                  onCancelExport={cancelExport}
                  themeId={themeId}
                  onThemeChange={setThemeId}
                  laps={laps}
                  videoDuration={videoMeta?.duration}
                />
              </div>
            </div>

            {/* 时间轴与圈选择 */}
            {data && <div className="work-timeline" aria-disabled={exporting}>
                <Timeline
                  key={mediaGeneration.current}
                  onPause={() => videoRef.current?.pause()}
                  relativeTime={data.meta.relativeTime}
                  dataStartT={data.meta.startTime}
                  dataEndT={data.meta.endTime}
                  samples={data.samples}
                  dataOffsetMs={dataOffsetMs}
                  onDataOffsetChange={t => { setSyncMsg(null); setDataOffsetMs(t) }}
                  videoOffsetMs={videoOffsetMs}
                  onVideoOffsetChange={moveVideo}
                  videoDuration={videoMeta?.duration ?? 0}
                  playheadT={playheadT}
                  onPlayheadChange={onPlayheadChange}
                  currentSample={currentSample}
                  strip={strip}
                  videoName={video?.name}
                  locked={locked || syncing || exporting || loading || !!gateEdit}
                  editingGate={!!gateEdit}
                  onToggleLock={() => { if (!syncing && !exporting && !loading) setLocked(v => !v) }}
                  laps={preview?.laps ?? baseLaps}
                  onAutoSync={log && video && !exporting && !gateEdit
                    ? () => syncPair(video.file, data.samples, dataOffsetMs) : undefined}
                  outputRange={gateEdit ? undefined : plan}
                  syncing={syncing || loading}
                  onJumpToLap={(lap) => {
                    if (gateEdit) videoRef.current?.pause()
                    if (lap) {
                      onPlayheadChange(lapSeekTime(lap.startT, data.meta.startTime, dataOffsetMs, !!video))
                    } else {
                      onPlayheadChange(dataOffsetMs)
                    }
                  }}
                  exportRangeSelection={exportRangeSelection}
                  onExportRangeChange={(selection) => {
                    if (exporting) return
                    setSettings({
                      ...settings,
                      exportMode: selection.mode,
                      selectedLap: selection.selectedLapNum,
                      customStart: selection.customStartSec,
                      customEnd: selection.customEndSec,
                    })
                  }}
                />
            </div>}
          </div>
        </section>
      </div>

      {/* 分析页与拖放 */}
      <Suspense fallback={<TrackLoading />}>
        {compareFiles && <GpsCompare files={compareFiles}
          work={() => navigate('work', () => setCompareFiles(undefined))}
          track={() => openStudio()} />}
        {studio && <Studio
          onCompare={() => openGpsCompare()}
          initialVideoSec={entryTime}
          initialCompare={compareOnEntry}
          useTrackGate={data?.meta.deltaSource === 'gps' && autoLapPos === null && !fileLine}
          relativeTime={data?.meta.relativeTime} videoDuration={videoMeta?.duration}
          samples={data?.samples} laps={comparableLaps} url={video?.url}
          onLog={!video && !data ? file => updateMedia(null, file) : undefined}
          logError={error}
          onClose={(videoSec) => {
            if (video && videoSec != null) onPlayheadChange(videoOffsetMs + videoSec * 1000)
            if (['#mailang-local', '#tracks'].includes(location.hash)) {
              const url = new URL(location.href)
              url.hash = ''
              url.searchParams.delete('duel')
              history.replaceState(history.state, '', url)
            }
            setStudio(false)
          }}
        />}
      {showLapCompare && video && data && comparableLaps.length >= 2 && <LapCompare videoUrl={video.url} samples={data.samples} laps={comparableLaps} unit={settings.unit}
        onClose={() => navigate('work', () => setShowLapCompare(false))}
        onTrack={() => openStudio()} />}
      </Suspense>
      {dragHover && (
        <div className="drop-zone absolute inset-0 bg-blue-500/10 border-4 border-dashed border-blue-400 pointer-events-none flex items-center justify-center z-50">
          <div className="text-2xl text-blue-300 font-bold">放手以导入文件</div>
        </div>
      )}

      {saveDialog}
      {/* 更新说明弹窗 */}
      <ChangelogModal 
        isOpen={showChangelog} 
        onClose={() => setShowChangelog(false)} 
      />
    </div>
  )
}

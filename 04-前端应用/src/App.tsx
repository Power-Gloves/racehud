import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { ParsedVbo, Sample, VboMeta } from './types'
import type { VideoFile } from './types'
import PreviewStage from './components/PreviewStage'
import Timeline from './components/Timeline'
import LibraryPanel from './components/LibraryPanel'
import SettingsPanel, { useDefaultSettings } from './components/SettingsPanel'
import HudCanvas from './components/HudCanvas'
import ChangelogModal from './components/ChangelogModal'
const Studio = lazy(() => import('./mailang/Studio'))
import LapCompare from './components/LapCompare'
import { createSession } from './telemetry/session'
import { exportPlan } from './export/plan'
import './workspace.css'
import { HUD_W, HUD_H } from './themes/layout'
import { DEFAULT_THEME_ID, getTheme, type HudFrame } from './themes'
import { autoSync, type AutoSyncResult } from './telemetry'
import { useTelemetry } from './hooks/useTelemetry'
import { usePairing } from './hooks/usePairing'
import { createStartLightsCue } from './themes/startLights'
import { getComparableLaps } from './telemetry/lapCompare'

const VERSION = 'v3.0.0'

export default function App() {
  const { data, finishLine, crossings, fileLine, autoLapPos, loadData, updateGate, unloadData } = useTelemetry()
  const [error, setError] = useState<string | null>(null)
  const [video, setVideo] = useState<VideoFile | null>(null)
  const [videoMeta, setVideoMeta] = useState<{ duration: number; width: number; height: number } | null>(null)
  const [videoCurrentTime, setVideoCurrentTime] = useState(0)
  const videoRef = useRef<HTMLVideoElement>(null)

  const { videoOffsetMs, setVideoOffsetMs, dataOffsetMs, setDataOffsetMs, playheadT, setPlayheadT,
    locked, setLocked, syncing, setSyncing, syncMsg, setSyncMsg, syncGeneration, syncAbortRef, resetPair } = usePairing()
  const [rotation, setRotation] = useState(0)
  const [library, setLibrary] = useState(false)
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
  const dataGeneration = useRef(0)
  const videoGeneration = useRef(0)

  // 工作模式：'video-only' = 带GPS的视频；'video+data' = 视频 + 外置GPS
  type Mode = 'video-only' | 'video+data'
  const [mode, setMode] = useState<Mode>('video-only')

  const needsMedia = !video || (!data && mode === 'video+data')
  const libraryVisible = library || needsMedia
  const theme = useMemo(() => getTheme(themeId), [themeId])

  const [dragHover, setDragHover] = useState(false)

  // 导出状态
  const [exporting, setExporting] = useState(false)
  const [exportProgress, setExportProgress] = useState(0)
  const exportAbortRef = useRef<AbortController | null>(null)

  // 更新说明弹窗状态
  const [showChangelog, setShowChangelog] = useState(false)
  const [studio, setStudio] = useState(location.hash === '#mailang-local')
  const [showLapCompare, setShowLapCompare] = useState(false)

  async function handleExport() {
    if (!video || !data || !videoMeta || !plan || exporting || syncing || loading) return
    const { startSec, endSec, name, outputWidth, outputHeight } = plan
    const filename = 'racehud_' + name + Date.now() + '.mp4'
    setError(null)
    setPhase('选择位置')
    setExporting(true)
    setExportProgress(0)
    videoRef.current?.pause()
    setSyncMsg('正在导出，请勿关闭页面…')
    const abort = new AbortController()
    exportAbortRef.current = abort
    
    try {
      const picker = (window as Window & { showSaveFilePicker?: (options: unknown) => Promise<FileSystemFileHandle> }).showSaveFilePicker
      const destination = picker ? await picker.call(window, {
        suggestedName: filename,
        types: [{ description: 'MP4 视频', accept: { 'video/mp4': ['.mp4'] } }],
      }) : undefined
      const { exportVideo, downloadBlob } = await import('./export/exporter')
      setPhase('正在编码')
      const blob = await exportVideo({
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
      if (!destination) downloadBlob(blob, filename)
      setSyncMsg('✓ 导出完成')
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

  /** 切换模式：清空所有已加载内容，重置状态 */
  function switchMode(next: Mode) {
    if (next === mode) return
    dataGeneration.current++
    videoGeneration.current++
    resetPair(0)
    cancelExport()
    setShowLapCompare(false)
    resetOptions()
    setLoading(false)
    setLibrary(false)
    setRotation(0)
    setVideo(null)
    setVideoMeta(null)
    setVideoCurrentTime(0)
    unloadData()
    setMode(next)
  }

  /**
   * 自动对齐：提取视频内嵌加速度，与 GPS 数据加速度互相关求时间偏移，
   * 据此调整 videoOffsetMs（保持 dataOffsetMs 不动）。
   */
  async function handleAutoSync() {
    if (!video || !data) {
      setSyncMsg('需要同时加载视频和数据文件')
      return
    }
    if (syncing || exporting || loading) return
    const request = ++syncGeneration.current
    const syncAbort = new AbortController()
    syncAbortRef.current = syncAbort
    setSyncing(true)
    setError(null)
    setSyncMsg('正在智能对齐…')
    try {
      const res: AutoSyncResult | null = await autoSync(
        video.file,
        data.samples,
        (r) => { if (request === syncGeneration.current) setSyncMsg(`正在解析视频遥测… ${(r * 100).toFixed(0)}%`) },
        syncAbort.signal,
      )
      if (request !== syncGeneration.current) return
      if (!res) {
        setSyncMsg('该视频不含可识别的内嵌遥测（需 DJI / GoPro），请手动对齐')
        return
      }
      // lagSeconds 含义：data 索引 i 对应 video 索引 i+lag → video 时间 = data 时间 + lag
      // 时间轴换算：视频秒 = (playheadT - videoOffsetMs)/1000；GPS = startTime+(playheadT-dataOffsetMs)
      // 要让 video 比 data 晚 lag 秒：videoOffsetMs = dataOffsetMs - lag*1000
      if (res.confidence < 0.1 || res.score < 0.3) {
        setSyncMsg('对齐信号不可靠，已保留原偏移，请手动对齐'); return
      }
      const newVideoOffset = dataOffsetMs - res.lagSeconds * 1000
      setVideoOffsetMs(newVideoOffset)
      setLocked(true)
      const conf = (res.confidence * 100).toFixed(0)
      setSyncMsg(`✓ 对齐完成（${res.videoTelemetry.model}，置信度 ${conf}%，偏移 ${res.lagSeconds.toFixed(2)}s）`)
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
    setSyncMsg('手动对齐')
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
  const state = useMemo(() => session?.at(gpsTimeAtPlayhead), [session, gpsTimeAtPlayhead])
  const baseLaps = session?.laps ?? []
  const laps = state?.laps ?? []
  const currentSample = state?.current ?? null
  const currentLap = state?.currentLap ?? null
  const bestLap = session?.bestLap ?? null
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
      finishLine: finishLine ?? undefined,
      unit: settings.unit,
      startLights,
    }
  }, [data, currentSample, gpsTimeAtPlayhead, laps, bestLap, currentLap, finishLine, settings.unit, startLights])

  // 只接收最后一次选择的文件，失败也要移除旧的导出范围。
  async function handleTelemetryFile(file: File) {
    const request = ++dataGeneration.current
    setLoading(true)
    setError(null)
    syncGeneration.current++
    syncAbortRef.current?.abort()
    setSyncing(false)
    setSyncMsg('正在解析外置 GPS…')
    cancelExport()
    setShowLapCompare(false)
    try {
      const { parseTelemetryFile } = await import('./telemetry')
      const parsed = await parseTelemetryFile(file)
      if (request !== dataGeneration.current) return
      acceptData(parsed)
    } catch (e) {
      if (request === dataGeneration.current) {
        clearData()
        setError('解析失败：' + (e instanceof Error ? e.message : String(e)))
      }
    } finally {
      if (request === dataGeneration.current) setLoading(false)
    }
  }

  function clearData() {
    dataGeneration.current++
    cancelExport()
    resetPair(0)
    resetOptions()
    setShowLapCompare(false)
    unloadData()
    setLoading(false)
  }

  function acceptData(parsed: ParsedVbo) {
    resetPair(parsed.meta.startTime)
    setPlayheadT(parsed.meta.startTime + (videoRef.current?.currentTime ?? 0) * 1000)
    setLibrary(false)
    resetOptions()
    return loadData(parsed)
  }

  function changeGate(position: number | null, useFile = false) {
    updateGate(position, useFile)
    // 重分圈后相同的圈号可能已指向其他区间，需重新选择导出圈。
    setSettings(prev => prev.exportMode === 'lap' ? { ...prev, selectedLap: undefined } : prev)
  }

  // 选择视频：建 blob URL +（若无外部数据）探测视频内嵌 GPS 遥测当数据源
  async function handleVideoChosen(v: VideoFile, selectedMode = mode) {
    const request = ++videoGeneration.current
    if (selectedMode === 'video-only') dataGeneration.current++
    cancelExport()
    setShowLapCompare(false)
    resetPair(selectedMode === mode && mode === 'video+data' ? data?.meta.startTime ?? 0 : 0)
    resetOptions()
    setRotation(0)
    setLibrary(false)
    setVideo(v)
    setVideoMeta(null)
    setVideoCurrentTime(0)

    // 若已有外部 DLAP/VBO 数据，不覆盖
    if (selectedMode === 'video+data') return
    setLoading(true)
    unloadData()

    // 探测视频内嵌遥测
    try {
      setSyncMsg('正在检测视频内嵌遥测…')
      const { extractVideoTelemetry } = await import('./telemetry')
      const vt = await extractVideoTelemetry(v.file, (r) =>
        { if (request === videoGeneration.current) setSyncMsg(`正在解析视频遥测… ${(r * 100).toFixed(0)}%`) })
      if (request !== videoGeneration.current) return
      if (vt?.hasGps && vt.samples && vt.samples.length > 1) {
        // 视频自带 GPS → 组装 + 自动分圈（场景3）
        const samples = vt.samples as unknown as Sample[]
        const meta: VboMeta = {
          startTime: samples[0].t,
          endTime: samples[samples.length - 1].t,
          duration: samples[samples.length - 1].t - samples[0].t,
          model: vt.model,
          source: 'gopro',
          columns: ['lat', 'lng', 'speed', 'altitude', 'heading'],
          sampleRate: Math.round((samples.length - 1) / Math.max(1, (samples[samples.length - 1].t - samples[0].t) / 1000)),
          count: samples.length,
        }
        // 保存原始 samples 用于后续重新分圈
        const lapInfo = acceptData({ samples, meta })
        const lapMsg = lapInfo.lapCount > 0 ? `，自动分出 ${lapInfo.lapCount} 圈（可在右栏微调起跑线）` : ''
        setSyncMsg(`✓ 已从 ${vt.model} 提取内嵌 GPS（${samples.length} 点）${lapMsg}`)
      } else if (vt && !vt.hasGps) {
        setSyncMsg(`${vt.model} 仅含加速度，请使用外置 GPS 模式`)
      } else {
        setSyncMsg('未检测到内嵌 GPS，请在素材管理中切换到外置模式')
      }
    } catch {
      if (request === videoGeneration.current) setSyncMsg('未能读取视频遥测，请检查格式或使用外置 GPS')
    } finally {
      if (request === videoGeneration.current) setLoading(false)
    }
  }

  // 拖拽文件到页面任意位置
  async function handleDrop(e: React.DragEvent) {
    e.preventDefault()
    setDragHover(false)
    if (exporting) return
    const files = Array.from(e.dataTransfer.files)
    const gpsFile = files.find(f => /\.(vbo|dlap)$/i.test(f.name))
    const videoFile = files.find(f => f.type.startsWith('video/') || /\.(mp4|mov)$/i.test(f.name))
    const selectedMode = gpsFile ? 'video+data' : mode
    if (selectedMode !== mode) switchMode(selectedMode)
    if (gpsFile) void handleTelemetryFile(gpsFile)
    if (videoFile) await handleVideoChosen({ file: videoFile, url: URL.createObjectURL(videoFile), name: videoFile.name, size: videoFile.size }, selectedMode)
  }

  return (
    <div
      className="fixed inset-0 bg-bg overflow-hidden"
      onDragEnter={(e) => { e.preventDefault(); setDragHover(true) }}
      onDragOver={(e) => { e.preventDefault() }}
      onDragLeave={(e) => { e.preventDefault(); setDragHover(false) }}
      onDrop={handleDrop}
    >
      <div className="workspace">
        <section className="work-shell">
          <header className="work-top">
            <h1>RACE<span>HUD</span></h1>
            <button title="查看更新说明" className="version" onClick={() => setShowChangelog(true)}>{VERSION}</button>
            <button disabled={exporting || needsMedia} aria-expanded={libraryVisible} onClick={() => setLibrary(!libraryVisible)}>素材管理</button>
            <button
              type="button"
              disabled={exporting || loading || syncing || !video || comparableLaps.length < 2}
              onClick={() => { videoRef.current?.pause(); setShowLapCompare(true) }}
              title={comparableLaps.length < 2 ? '需要至少两圈有完整 GPS 和视频覆盖的圈' : '比较两圈视频与行车线'}
              className="compare-action"
            >双圈对比</button>
            <button disabled={exporting || loading || syncing} onClick={() => { videoRef.current?.pause(); setStudio(true) }}>赛道设计</button>
            <span role="status" className={error ? 'notice error' : 'notice'} title={error ?? syncMsg ?? ''}>{error ?? syncMsg ?? (mode === 'video-only' ? 'GoPro · 内嵌 GPS' : '外置 GPS · 可手动或智能对齐')}</span>
          </header>
          <div className="work-body">
            <div className="work-grid">
              <div className="work-media" hidden={!libraryVisible}>
                <fieldset disabled={exporting} className="h-full"><LibraryPanel
                  mode={mode}
                  onModeChange={switchMode}
                  data={data}
                  video={video}
                  onTelemetryFile={handleTelemetryFile}
                  loading={loading}
                  onChooseVideo={(v) => {
                    if (v) handleVideoChosen(v)
                    else {
                      videoGeneration.current++
                      if (mode === 'video-only') clearData()
                      else resetPair(data?.meta.startTime ?? 0)
                      resetOptions()
                      setShowLapCompare(false)
                      setVideo(null); setVideoMeta(null); setVideoCurrentTime(0)
                      setRotation(0)
                    }
                  }}
                  onClearData={clearData}
                /></fieldset>
              </div>
              {/* 中：预览舞台 */}
              <div className="min-w-0 min-h-0">
                <PreviewStage
                  ref={videoRef}
                  rotation={rotation} onRotate={() => setRotation(r => (r + 90) % 360)}
                  sourceLabel={data && !currentSample ? '当前时间无 GPS' : state?.deltaSource}
                  disabled={exporting}
                  video={video}
                  videoMeta={videoMeta}
                  currentTime={videoCurrentTime}
                  onLoaded={setVideoMeta}
                  onTimeUpdate={setVideoCurrentTime}
                  hasData={!!data}
                  onReplay={loading || syncing ? undefined : () => setStudio(true)}
                  hudOverlay={hudFrame ? <HudCanvas theme={theme} frame={hudFrame} designWidth={HUD_W} designHeight={HUD_H} /> : null}
                />
              </div>

              {/* 右：设置 */}
              <div className="min-w-0 min-h-0">
                <SettingsPanel
                  phase={phase}
                  rangeLabel={rangeError ?? (plan ? (plan.partial ? '片段 · ' : '') + plan.startSec.toFixed(2) + ' – ' + plan.endSec.toFixed(2) + ' 秒' : undefined)}
                  hasFileLine={!!data?.meta.fileLine} fileLine={fileLine} crossings={crossings}
                  onFileLine={() => changeGate(null, true)}
                  settings={settings}
                  onChange={setSettings}
                  onExport={handleExport}
                  exportEnabled={!!plan && !loading && !syncing && !exporting}
                  exporting={exporting}
                  exportProgress={exportProgress}
                  onCancelExport={cancelExport}
                  themeId={themeId}
                  onThemeChange={setThemeId}
                  autoLapEnabled={!!data}
                  autoLapPos={autoLapPos}
                  onAutoLapPosChange={changeGate}
                  laps={laps}
                  videoDuration={videoMeta?.duration}
                />
              </div>
            </div>

            {/* 时间轴与圈选择 */}
            <div className={data ? "work-timeline" : "work-empty"} aria-disabled={exporting}>
              {data ? (
                <Timeline
                  dataStartT={data.meta.startTime}
                  dataEndT={data.meta.endTime}
                  samples={data.samples}
                  dataOffsetMs={dataOffsetMs}
                  onDataOffsetChange={t => { setSyncMsg('手动对齐'); setDataOffsetMs(t) }}
                  videoOffsetMs={videoOffsetMs}
                  onVideoOffsetChange={moveVideo}
                  videoDuration={videoMeta?.duration ?? 0}
                  playheadT={playheadT}
                  onPlayheadChange={onPlayheadChange}
                  currentSample={currentSample}
                  videoName={video?.name}
                  locked={locked || syncing || exporting || loading}
                  onToggleLock={() => { if (!syncing && !exporting && !loading) setLocked(v => !v) }}
                  laps={baseLaps}
                  onAutoSync={mode === 'video+data' && video && !exporting ? handleAutoSync : undefined}
                  outputRange={plan}
                  syncing={syncing || loading}
                  onJumpToLap={(lap) => {
                    if (lap) {
                      const gpsTarget = lap.startT
                      const targetT = gpsTarget - data.meta.startTime + dataOffsetMs
                      onPlayheadChange(targetT)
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
              ) : (
                <div className="bg-black-18 rounded-lg h-full flex items-center justify-center text-gray-66 text-sm border border-[#404243]">
                  导入视频和 GPS 数据后显示时间轴
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* 分析页与拖放 */}
      {studio && <Suspense fallback={<div className="fixed inset-0 z-50 bg-bg">载入赛道…</div>}>
        <Studio
          useTrackGate={data?.meta.deltaSource === 'gps' && autoLapPos === null && !fileLine}
          relativeTime={data?.meta.relativeTime} videoDuration={videoMeta?.duration}
          samples={data?.samples} laps={comparableLaps} url={video?.url}
          onClose={() => setStudio(false)}
        />
      </Suspense>}
      {showLapCompare && video && comparableLaps.length >= 2 && <LapCompare videoUrl={video.url} laps={comparableLaps} unit={settings.unit} onClose={() => setShowLapCompare(false)} />}
      {dragHover && (
        <div className="absolute inset-0 bg-orange-500/10 border-4 border-dashed border-orange-400 pointer-events-none flex items-center justify-center z-50">
          <div className="text-2xl text-orange-300 font-bold">放手以导入文件</div>
        </div>
      )}

      {/* 更新说明弹窗 */}
      <ChangelogModal 
        isOpen={showChangelog} 
        onClose={() => setShowChangelog(false)} 
      />
    </div>
  )
}

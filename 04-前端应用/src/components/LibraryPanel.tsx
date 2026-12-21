import { pickerAccept } from './pickerAccept'
import type { Filmstrip } from './filmstrip'
import type { LapInfo } from '../types'
import { hasFinish, lapClock } from '../telemetry/session'
import { measureLapDistance } from '../telemetry/lapDistance'
import { memo, type RefObject } from 'react'
import type { ParsedVbo, VideoFile } from '../types'
import { mediaTypes } from '../telemetry/media'

interface Props {
  info: Filmstrip['info']
  meta: { width: number; height: number; duration: number } | null
  laps: LapInfo[]
  video: VideoFile | null
  log: File | null
  data: ParsedVbo | null
  loading: boolean
  error: string | null
  picker: RefObject<HTMLInputElement>
  onFiles: (files: FileList) => void
  removeVideo: () => void
  removeLog: () => void
  exportVbo?: () => void
}

export default function LibraryPanel({
  meta,
  info,
  laps,
  video,
  log,
  data,
  loading,
  error,
  picker,
  onFiles,
  removeVideo,
  removeLog,
  exportVbo,
}: Props) {
  const hint = !loading && !data && (log ? '请更换或移除 GPS 日志' : video ? '仅预览 · 请添加 DLAP 或 VBO' : null)
  return (
    <aside className="flex h-full w-full flex-col">
      <input
        ref={picker}
        type="file"
        multiple
        accept={pickerAccept(mediaTypes)}
        className="hidden"
        aria-label="视频和 GPS 日志"
        onChange={(e) => {
          if (e.target.files?.length) onFiles(e.target.files)
          e.target.value = ''
        }}
      />
      <div className="flex flex-1 min-h-0 w-full flex-col overflow-y-auto">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <FolderIcon className="h-5 w-5" />
          素材管理
        </h2>
        <button
          type="button"
          className="media-file"
          onClick={() => picker.current?.click()}
        >
          <PlusIcon className="h-4 w-4" />
          {video || log ? '添加或替换素材' : '添加素材'}
        </button>
        {video && (
          <Asset
            label="视频"
            file={video.file}
            remove={removeVideo}
            detail={
              meta
                ? [
                    meta.width + ' × ' + meta.height,
                    lapClock(meta.duration).split('.')[0],
                    info?.fps ? info.fps.toFixed(1) + ' fps' : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : (video.size / 1048576).toFixed(1) + ' MB'
            }
          >
            {info?.poster && <img src={info.poster} alt="" />}
          </Asset>
        )}
        {(log || data) && (
          <Asset
            label={log ? 'GPS 日志' : '内嵌 GPS'}
            action={exportVbo && (
              <button className="asset-vbo" type="button" onClick={exportVbo}
                title="单独下载整段视频的 GPS 轨迹">
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none"
                  stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 3v12m-5-5 5 5 5-5M3 15v4q0 2 2 2h14q2 0 2-2v-4" />
                </svg>
                导出 VBO
              </button>
            )}
            file={log}
            remove={log ? removeLog : undefined}
            detail={
              data
                ? data.samples.length.toLocaleString() +
                  ' 点 · ' +
                  data.meta.sampleRate +
                  ' Hz'
                : loading
                  ? ''
                  : '读取失败'
            }
          >
            {data && <Route data={data} />}
          </Asset>
        )}
        {data && <Summary data={data} laps={laps} />}
        {hint && !error && <p className="text-sm text-gray-66">{hint}</p>}
        {!video && !log && <MediaGuide />}
      </div>
    </aside>
  )
}

export function CameraArt() {
  return (
    <svg className="camera-art" viewBox="0 0 220 110" aria-hidden="true">
      <path
        d="M7 88Q8 71 42 65L157 43C209 34 236 72 184 83L79 103Q5 117 7 88Z"
        stroke="#479dff"
        strokeWidth="2"
        fill="none"
      />
      <use href="#asset-camera" x="55" y="5" />
      <circle cx="171" cy="86" r="9" fill="#4ee8bf" opacity=".25" />
      <circle cx="171" cy="86" r="4" fill="#4ee8bf" stroke="white" />
    </svg>
  )
}

function MediaGuide() {
  return (
    <ul
      title="视频 MP4 / MOV　·　GPS 日志 DLAP / VBO"
      className="media-guide"
      aria-label="支持的素材组合"
    >
      <li>
        <strong>视频自带 GPS</strong>
        <span>GoPro · 原片直读</span>
        <svg viewBox="0 0 112 88" aria-hidden="true">
          <defs>
            <linearGradient id="camera-body" x2=".4" y2="1">
              <stop stopColor="#7696bc" />
              <stop offset=".4" stopColor="#314962" />
              <stop offset="1" stopColor="#101b2c" />
            </linearGradient>
            <radialGradient id="camera-glass" cx=".35" cy=".25">
              <stop stopColor="#b0ebff" />
              <stop offset=".2" stopColor="#4694ff" />
              <stop offset=".58" stopColor="#122755" />
              <stop offset="1" stopColor="#030b18" />
            </radialGradient>
          </defs>
          <g id="asset-camera" transform="rotate(-12 60 44)">
            <rect
              x="20"
              y="19"
              width="82"
              height="57"
              rx="10"
              fill="#0a1425"
              stroke="#415875"
            />
            <rect
              x="14"
              y="14"
              width="82"
              height="57"
              rx="10"
              fill="url(#camera-body)"
              stroke="#98bde0"
            />
            <rect
              x="23"
              y="26"
              width="25"
              height="23"
              rx="4"
              fill="#101c32"
              stroke="#93adce"
            />
            <path d="M33 33v10l8-5z" fill="#92d7ff" />
            <path d="M24 58h6m2 0h6m2 0h6" stroke="#52bdff" strokeWidth="4" />
            <rect
              x="54"
              y="17"
              width="40"
              height="40"
              rx="8"
              fill="#0c182d"
              stroke="#809ebe"
            />
            <circle
              cx="74"
              cy="37"
              r="16"
              fill="url(#camera-glass)"
              stroke="#344c70"
              strokeWidth="3"
            />
            <circle cx="74" cy="37" r="6" fill="#050c1e" stroke="#4693ec" />
            <circle cx="78" cy="33" r="2" fill="white" />
          </g>
        </svg>
      </li>
      <li>
        <strong>视频 + GPS 日志</strong>
        <span>大疆 · 智能对齐</span>
        <svg viewBox="0 0 112 88" aria-hidden="true">
          <g transform="rotate(-10 56 44)">
            <rect
              x="18"
              y="12"
              width="76"
              height="44"
              rx="7"
              fill="#254942"
              stroke="#90e4cd"
            />
            <path
              d="M22 20h68M22 48h68"
              stroke="#81c9b8"
              strokeDasharray="5 4"
              strokeWidth="4"
            />
            <path d="M52 26v16l13-8z" fill="#b6ffee" />
            <rect
              x="8"
              y="46"
              width="95"
              height="28"
              rx="6"
              fill="#0d2b2b"
              stroke="#4a998a"
            />
            <path
              d="M13 61h9l4-4 5 10 5-16 5 13 5-7 5 4h10l4-5 4 12 5-15 5 10 4-5 5 3h10"
              fill="none"
              stroke="#62f0ca"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <path d="M56 43v36" stroke="white" />
            <circle cx="56" cy="61" r="3" fill="white" />
          </g>
        </svg>
      </li>
      <li>
        <strong>仅 GPS 日志</strong>
        <span>圈速 · 三维复盘</span>
        <svg viewBox="0 0 112 88" aria-hidden="true">
          <g transform="rotate(-18 56 44)" fill="none">
            <defs>
              <path
                id="media-circuit"
                d="M22 64C4 64 5 44 17 33L34 18C44 9 56 15 52 27L47 40C44 49 56 52 61 43L71 25C79 11 99 18 99 32V51Q99 65 84 65Z"
              />
            </defs>
            <use href="#media-circuit" stroke="#694829" strokeWidth="10" />
            <use
              href="#media-circuit"
              y="-4"
              stroke="#ffbd70"
              strokeWidth="7"
            />
            <use
              href="#media-circuit"
              y="-4"
              stroke="#684126"
              strokeWidth="3"
            />
            <circle cx="73" cy="61" r="10" fill="#ffb158" opacity=".35" />
            <circle
              cx="73"
              cy="61"
              r="5"
              fill="#ff9d30"
              stroke="white"
              strokeWidth="2"
            />
          </g>
        </svg>
      </li>
    </ul>
  )
}

const Route = memo(function Route({ data }: { data: ParsedVbo }) {
  const pts = data.samples.filter(
    (_, i) => i % Math.ceil(data.samples.length / 1600) === 0,
  )
  if (pts.length < 2) return null
  const xs = pts.map((p) => p.lng * Math.cos((pts[0].lat * Math.PI) / 180)),
    ys = pts.map((p) => -p.lat)
  const x = Math.min(...xs),
    y = Math.min(...ys)
  const w = Math.max(...xs) - x,
    h = Math.max(...ys) - y
  const scale = Math.min(96 / (w || 1e-9), 50 / (h || 1e-9))
  return (
    <svg viewBox="0 0 104 58" aria-label="本次 GPS 轨迹">
      <polyline
        points={xs
          .map(
            (v, i) =>
              (52 + (v - x - w / 2) * scale).toFixed(1) +
              ',' +
              (29 + (ys[i] - y - h / 2) * scale).toFixed(1),
          )
          .join(' ')}
        fill="none"
        stroke="#5fe5bb"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  )
})

const Summary = memo(function Summary({
  data,
  laps,
}: {
  data: ParsedVbo
  laps: LapInfo[]
}) {
  const complete = laps.filter((l) => hasFinish(laps, l, data.samples[0]?.t))
  const best = complete.find((l) => l.isBest)
  if (!best) return null
  const distance = measureLapDistance(data.samples, best.startT, best.endT)
  return (
    <section className="session-summary">
      <div>
        最快圈 · 第 {best.lapNum} 圈 <span>共 {complete.length} 圈</span>
      </div>
      <strong>{lapClock(best.lapTime, 3)}</strong>
      {distance && (
        <span title="最快圈的 GPS 行车距离">
          {distance.meters.toFixed(1)} m
        </span>
      )}
    </section>
  )
})

function Asset({
  label,
  action,
  file,
  detail,
  remove,
  children,
}: {
  label: string
  action?: React.ReactNode
  file: File | null
  detail: string
  remove?: () => void
  children: React.ReactNode
}) {
  return (
    <section className="asset-card" data-video={label === '视频'}>
      <div>
        <strong>{label}</strong>
        {remove && (
          <button
            type="button"
            onClick={remove}
            aria-label={'移除' + label}
            title={'移除' + label}
          >
            <XIcon className="h-4 w-4" />
          </button>
        )}
      </div>
      {children}
      {file && (
        <div className="truncate" title={file.name}>
          {file.name}
        </div>
      )}
      {action ? <div className="asset-actions"><small>{detail}</small>{action}</div> : <small>{detail}</small>}
    </section>
  )
}

/* ============== Icons ============== */

function FolderIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
    >
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" />
    </svg>
  )
}

function PlusIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

function XIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <path d="M6 6l12 12M18 6l-12 12" />
    </svg>
  )
}

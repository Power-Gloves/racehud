import GatePicker, { GateEntry, type GateProps } from './GatePicker'
import { Icon } from '../mailang/Instruments'
import { useState, useEffect } from 'react'
import ThemePicker from './ThemePicker'


export interface ExportSettings {
  embedGps?: boolean
  vehicleType: 'car' | 'motor'
  unit: 'kph' | 'mph'
  resolution: '720p' | '1080p' | '2k' | '4k'
  exportMode: 'full' | 'lap' | 'custom'  // 导出模式
  selectedLap?: number  // 选择的圈号（lap模式）
  customStart?: number  // 自定义起始时间（秒）
  customEnd?: number    // 自定义结束时间（秒）
  bufferBefore: number  // 圈导出前置缓冲秒数
  bufferAfter: number   // 圈导出后置缓冲秒数
  startLights: boolean  // 单圈起点前的五盏红灯
}

interface Props {
  seconds?: number
  phase: string
  rangeLabel?: string
  gate: GateProps | null
  settings: ExportSettings
  onChange: (s: ExportSettings) => void
  onExport: () => void
  exportEnabled?: boolean
  /** 是否正在导出 */
  exporting?: boolean
  /** 导出进度 0~1 */
  exportProgress?: number
  /** 取消导出 */
  onCancelExport?: () => void
  themeId: string
  onThemeChange: (id: string) => void
  /** 圈信息（用于选择圈号） */
  laps?: Array<{ lapNum: number; lapTime: number }>
  /** 视频总时长（秒） */
  videoDuration?: number
}

/**
 * 右栏：设置 + HUD 主题 + 导出
 */
export default function SettingsPanel({
  settings, onChange, onExport, exportEnabled,
  exporting, exportProgress, onCancelExport,
  themeId, onThemeChange,
  gate,
  laps, seconds, videoDuration, phase, rangeLabel,
}: Props) {
  const [start,setStart]=useState(0)
  useEffect(()=>setStart(exporting && phase==='正在编码' ? performance.now():0),[phase,exporting])
  const elapsed=start ? (performance.now()-start)/1000 : 0
  const progress=exportProgress ?? 0
  const eta=progress>0 && elapsed>3 ? Math.ceil(elapsed*(1-progress)/progress) : null
  if (gate?.edit) return <GatePicker {...gate} edit={gate.edit}/>
  return (
    <div className="inspector">
    <fieldset disabled={exporting} className="inspector-scroll">
      <h2 className="inspector-title"><Icon name="settings" />画面与导出</h2>
      <Field label="画面主题">
        <ThemePicker themeId={themeId} onChange={onThemeChange} />
      </Field>

      <div className="border-t border-[#2a2a2a]" />

      {gate && <GateEntry {...gate} />}

      <Field label="分辨率">
        <Segment
          options={[
            { value: '720p', label: '720p' },
            { value: '1080p', label: '1080p' },
            { value: '2k', label: '2K' },
            { value: '4k', label: '4K' },
          ]}
          value={settings.resolution}
          onChange={(v) => onChange({ ...settings, resolution: v as ExportSettings['resolution'] })}
        />
      </Field>

      <Field label="导出范围">
        <Segment
          options={[
            { value: 'full', label: '整个视频' },
            { value: 'lap', label: '单圈' },
            { value: 'custom', label: '自定义' },
          ]}
          value={settings.exportMode}
          onChange={(v) => {
            const newMode = v as ExportSettings['exportMode']
            onChange({ ...settings, exportMode: newMode })
          }}
        />
        {settings.exportMode === 'custom' && (
          <div className="mt-2 text-[10px] text-cyan-300">
            在下方输入视频中的起止秒数
          </div>
        )}
      </Field>

      {settings.exportMode === 'lap' && <Field label="选择圈号">
        <select aria-label="选择圈号" value={settings.selectedLap ?? ''} className="w-full bg-black-18 p-2 rounded text-sm"
          onChange={e => onChange({...settings, selectedLap: Number(e.target.value) || undefined})}>
          <option value="">选择圈号或点击圈旁的导出</option>
          {laps?.filter(l => l.lapNum > 0).map(l => <option key={l.lapNum} value={l.lapNum}>第 {l.lapNum} 圈 · {l.lapTime.toFixed(3)} s</option>)}
        </select>
      </Field>}

      {/* 单圈模式：前后缓冲设置 */}
      {settings.exportMode === 'lap' && (
        <div className="flex gap-2">
          <Field label="前置缓冲（秒）">
            <input
              type="number"
              min={0}
              max={30}
              step={0.5}
              value={settings.bufferBefore}
              onChange={(e) => {
                const val = parseFloat(e.target.value)
                if (!isNaN(val)) onChange({ ...settings, bufferBefore: Math.max(0, val) })
              }}
              className="w-full px-3 py-2 text-sm bg-black-18 text-white rounded border border-gray-600 focus:border-primary focus:outline-none"
            />
          </Field>
          <Field label="后置缓冲（秒）">
            <input
              type="number"
              min={0}
              max={30}
              step={0.5}
              value={settings.bufferAfter}
              onChange={(e) => {
                const val = parseFloat(e.target.value)
                if (!isNaN(val)) onChange({ ...settings, bufferAfter: Math.max(0, val) })
              }}
              className="w-full px-3 py-2 text-sm bg-black-18 text-white rounded border border-gray-600 focus:border-primary focus:outline-none"
            />
          </Field>
        </div>
      )}

      {settings.exportMode === 'lap' && (
        <div className="rounded-lg border border-[#404243] bg-black-18 px-3 py-3">
          <label className="flex items-center gap-2 cursor-pointer text-sm text-white">
            <input
              type="checkbox"
              checked={settings.startLights ?? true}
              onChange={(e) => onChange({ ...settings, startLights: e.target.checked })}
              className="accent-primary"
            />
            冲线红灯
          </label>
          <p className="text-[11px] text-slate-400 mt-2 leading-relaxed">
            冲线前最多 5 秒依次亮起，冲线时同时熄灭。预览与导出同步；无前置缓冲时不显示。
          </p>
        </div>
      )}

      {/* 自定义模式：输入起止时间 */}
      {settings.exportMode === 'custom' && videoDuration && (
        <div className="space-y-2">
          <Field label="起始时间（秒）">
            <input
              type="number"
              min={0}
              max={videoDuration}
              step={0.1}
              value={settings.customStart ?? 0}
              onChange={(e) => {
                const val = parseFloat(e.target.value)
                if (!isNaN(val)) onChange({ ...settings, customStart: Math.max(0, Math.min(videoDuration, val)) })
              }}
              className="w-full px-3 py-2 text-sm bg-black-18 text-white rounded border border-gray-600 focus:border-primary focus:outline-none"
            />
          </Field>
          <Field label="结束时间（秒）">
            <input
              type="number"
              min={0}
              max={videoDuration}
              step={0.1}
              value={settings.customEnd ?? videoDuration}
              onChange={(e) => {
                const val = parseFloat(e.target.value)
                if (!isNaN(val)) onChange({ ...settings, customEnd: Math.max(0, Math.min(videoDuration, val)) })
              }}
              className="w-full px-3 py-2 text-sm bg-black-18 text-white rounded border border-gray-600 focus:border-primary focus:outline-none"
            />
          </Field>
        </div>
      )}

    </fieldset>
    <div className="save-area">
      {rangeLabel && <p className="range-label">{rangeLabel}</p>}

      {exporting ? (
        <div className="space-y-2">
          {/* 进度条 */}
          {eta!==null && seconds && phase==='正在编码' && <div className="encode-estimate">
            <span>{(progress*seconds/elapsed).toFixed(2)}× 实时速度</span>
            <span>预计剩余 {Math.floor(eta/60)}:{String(eta%60).padStart(2,'0')}</span>
          </div>}
          <div className="relative h-3 rounded-full bg-black-18 overflow-hidden">
            <div
              className="absolute inset-y-0 left-0 bg-primary transition-all"
              style={{ width: `${(exportProgress ?? 0) * 100}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-cyan-300">
              {phase} · {Math.min(99.9, (exportProgress ?? 0) * 100).toFixed(1)}%
            </span>
            <button
              disabled={phase === '正在写入磁盘' || phase === '正在封装'} onClick={onCancelExport}
              className="px-3 py-1 text-xs rounded bg-[#404243] hover:bg-[#505253] text-white transition"
            >
              取消
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="gps-option" role="group" aria-label="嵌入 GPS 轨迹"
            title="将精确位置和时间写入视频，公开分享前可关闭">
            GPS
            <Segment
              options={[{ value: 'on', label: '开' }, { value: 'off', label: '关' }]}
              value={settings.embedGps === false ? 'off' : 'on'}
              onChange={v => onChange({ ...settings, embedGps: v === 'on' })}
            />
          </div>
          <button
            aria-label="导出带 HUD 的视频" title="在浏览器本地导出，素材不会上传"
            onClick={onExport}
            disabled={!exportEnabled}
            className="w-full py-3 bg-primary hover:opacity-90 disabled:bg-black-18 disabled:text-gray-66 text-white font-semibold rounded text-base transition uppercase tracking-wider"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" aria-hidden="true"><path d="M12 15V3m-5 5 5-5 5 5M4 13v7h16v-7"/></svg>
            <span>导出<span className="export-detail">带 HUD 的</span>视频</span>
          </button>
        </>
      )}
    </div></div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-[11px] text-gray-66 mb-1.5 uppercase tracking-wider">{label}</div>
      {children}
    </div>
  )
}

function Segment<T extends string>({ options, value, onChange }: {
  options: { value: T; label: string }[]
  value: T
  onChange: (v: T) => void
}) {
  return (
    <div className="grid grid-flow-col auto-cols-fr bg-black-18 rounded-lg p-0.5 gap-0.5">
      {options.map(opt => (
        <button
          key={opt.value}
          aria-pressed={value === opt.value}
          onClick={() => onChange(opt.value)}
          className={`text-xs py-1.5 rounded transition ${
            value === opt.value
              ? 'bg-[#404243] text-white font-semibold'
              : 'text-gray-66 hover:text-white'
          }`}
        >
          {['full','lap','custom'].includes(opt.value) && <svg className="scope-symbol" viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true">
            <path d={opt.value==='full'?'M2 5H22V19H2ZM10 9L15 12L10 15Z':opt.value==='lap'?'M5 21V3L18 6L15 10L18 14L5 11M10 5L10 12':'M7 4H4V20H7M17 4H20V20H17M8 12H16'}/>
          </svg>}
          {opt.label}
        </button>
      ))}
    </div>
  )
}

export function useDefaultSettings() {
  return useState<ExportSettings>({
    vehicleType: 'car',
    unit: 'kph',
    resolution: '1080p',
    exportMode: 'full',
    bufferBefore: 5,
    bufferAfter: 5,
    startLights: true,
    embedGps: true,
  })
}

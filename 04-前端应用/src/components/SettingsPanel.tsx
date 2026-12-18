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
  hasFileLine: boolean
  fileLine: boolean
  crossings: number
  onFileLine: () => void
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
  /** 自动分圈起跑线位置 0~1（仅自动分圈数据源时启用），null = 算法自动 */
  autoLapPos?: number | null
  onAutoLapPosChange?: (pos: number | null) => void
  /** 自动分圈是否可用（视频含 GPS 时） */
  autoLapEnabled?: boolean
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
  autoLapPos, onAutoLapPosChange, autoLapEnabled,
  laps, seconds, videoDuration, phase, rangeLabel, hasFileLine, fileLine, crossings, onFileLine,
}: Props) {
  const [start,setStart]=useState(0)
  useEffect(()=>setStart(exporting && phase==='正在编码' ? performance.now():0),[phase,exporting])
  const elapsed=start ? (performance.now()-start)/1000 : 0
  const progress=exportProgress ?? 0
  const eta=progress>0 && elapsed>3 ? Math.ceil(elapsed*(1-progress)/progress) : null
  return (
    <div className="inspector">
    <fieldset disabled={exporting} className="inspector-scroll">
      <h2 className="inspector-title"><Icon name="settings" />画面与导出</h2>
      <Field label="画面主题">
        <ThemePicker themeId={themeId} onChange={onThemeChange} />
      </Field>

      <div className="border-t border-[#2a2a2a]" />

      {autoLapEnabled && onAutoLapPosChange && (
        <>
          <Collapsible title="起跑线位置" defaultOpen={false}>
            <div className="space-y-3">
              {hasFileLine && <button className="file-gate" aria-pressed={fileLine} onClick={onFileLine}>使用文件起跑线</button>}
              <p className="text-xs text-slate-300">{fileLine ? '文件起跑线' : autoLapPos != null ? '手动起跑线' : '设备 / 自动'} · {crossings} 次过线</p>
              <div className="flex items-center gap-2">
                <input
                  aria-label="起跑线位置" type="range"
                  min={0}
                  max={1000}
                  value={Math.round((autoLapPos ?? 0.5) * 1000)}
                  onChange={(e) => onAutoLapPosChange(parseInt(e.target.value, 10) / 1000)}
                  className="flex-1 accent-primary"
                />
                <button
                  onClick={() => onAutoLapPosChange(null)}
                  className="text-[10px] px-2 py-1 rounded bg-[#2a2a2a] hover:bg-[#3a3a3a] text-gray-66 hover:text-white shrink-0"
                  title="恢复设备圈号 / 自动选择"
                >
                  恢复
                </button>
              </div>

              {/* 精确调整 - 全部改为按钮，突出常用的±0.05% */}
              {autoLapPos != null && (
                <div className="space-y-2">
                  {/* 第一行：±0.05% 大按钮（最常用） */}
                  <div className="flex items-center justify-center gap-3">
                    <button
                      onClick={() => onAutoLapPosChange(Math.max(0, autoLapPos - 0.0005))}
                      className="flex-1 px-2 py-2 text-xs font-bold bg-primary hover:brightness-110 text-white rounded-lg transition shadow-sm"
                      title="向前 0.05%"
                    >
                      ← 0.05%
                    </button>
                    <div className="px-4 py-2 text-sm font-mono font-bold text-blue-300 bg-black-18 rounded-lg min-w-[64px] text-center">
                      {(Math.round(autoLapPos * 2000) / 20).toFixed(2)}%
                    </div>
                    <button
                      onClick={() => onAutoLapPosChange(Math.min(1, autoLapPos + 0.0005))}
                      className="flex-1 px-2 py-2 text-xs font-bold bg-primary hover:brightness-110 text-white rounded-lg transition shadow-sm"
                      title="向后 0.05%"
                    >
                      0.05% →
                    </button>
                  </div>
                  
                  {/* 第二行：±1% 小按钮（粗调） */}
                  <div className="flex items-center justify-center gap-2">
                    <button
                      onClick={() => onAutoLapPosChange(Math.max(0, autoLapPos - 0.01))}
                      className="px-3 py-1.5 text-xs bg-[#404243] hover:bg-[#505253] text-slate-300 rounded transition"
                      title="向前 1%"
                    >
                      ← 1%
                    </button>
                    <span className="text-xs text-slate-500">粗调</span>
                    <button
                      onClick={() => onAutoLapPosChange(Math.min(1, autoLapPos + 0.01))}
                      className="px-3 py-1.5 text-xs bg-[#404243] hover:bg-[#505253] text-slate-300 rounded transition"
                      title="向后 1%"
                    >
                      1% →
                    </button>
                  </div>
                </div>
              )}

              {/* 说明文字 */}
              <div className="text-[10px] text-gray-66">
                {fileLine ? '未满两次过线时，可恢复自动线或移动滑块' : autoLapPos == null
                  ? '默认使用设备圈号（如有），否则自动分圈；移动滑块重新分圈'
                  : `当前位置: 沿轨迹 ${Math.round(autoLapPos * 100)}%`}
              </div>
            </div>
          </Collapsible>
          <div className="border-t border-[#2a2a2a]" />
        </>
      )}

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

function Collapsible({ title, defaultOpen = false, children }: {
  title: string
  defaultOpen?: boolean
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div>
      <button
        onClick={() => setOpen(o => !o)}
        className="flex items-center gap-1.5 text-[11px] text-gray-66 hover:text-white uppercase tracking-wider transition w-full"
      >
        <svg
          width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"
          className={`transition-transform ${open ? 'rotate-90' : ''}`}
        >
          <path d="M9 6l6 6-6 6" />
        </svg>
        <span>{title}</span>
      </button>
      {open && <div className="mt-2">{children}</div>}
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

import { supportsDriver } from './driver'
import type { Smoothing } from './path'
import { kits, type Model } from './showroom'
import { useState, useEffect } from 'react'

const styles = ['单线', '双轨', '虚线'] as const
const effects = ['细线', '渐隐', '霓虹', '实色'] as const
const karts = ['娱乐车', '竞技车'] as const
const colors = [
  '#ff702d',
  '#34e7ce',
  '#53a4ff',
  '#bc88ff',
  '#ff4965',
  '#ffffff',
]
export interface Look {
  align: boolean
  driver: boolean
  helmet: string
  suit: string
  marker: boolean
  closeUp: boolean
  dof: boolean
  smoothing: Smoothing
  model?: string
  kit?: number
  kart: (typeof karts)[number]
  style: (typeof styles)[number]
  effect: (typeof effects)[number]
  pixels: number
  width: number
  seconds: number
  enabled: boolean
  color: string
  opacity: number
}
const defaults: Look = {
  align: false,
  driver: true,
  helmet: '#ffcb28',
  suit: '#173456',
  marker: true,
  closeUp: false,
  dof: false,
  smoothing: '柔顺',
  kart: '娱乐车',
  style: '单线',
  effect: '细线',
  pixels: 2.5,
  width: 0.95,
  seconds: 3,
  enabled: true,
  color: colors[4],
  opacity: 100,
}
const key = 'racehud.mailang.look.v1'
export function useLook() {
  const [look, setLook] = useState<Look>(() => {
    try {
      const s = JSON.parse(localStorage.getItem(key) ?? 'null')
      if (
        s &&
        karts.includes(s.kart) &&
        styles.includes(s.style) &&
        effects.includes(s.effect) &&
        colors.includes(s.color) &&
        typeof s.enabled === 'boolean' &&
        [s.width, s.seconds, s.opacity].every(Number.isFinite) &&
        s.width >= 0.2 &&
        s.width <= 2 &&
        s.seconds >= 0.5 &&
        s.seconds <= 10 &&
        s.opacity >= 10 &&
        s.opacity <= 100
      )
        return {
          ...defaults,
          ...s,
          align: s.positionVersion === 2 && s.align === true,
          smoothing: ['原始', '平滑', '柔顺'].includes(s.smoothing)
            ? s.smoothing
            : '柔顺',
          pixels: Number.isFinite(s.pixels)
            ? Math.min(6, Math.max(1, s.pixels))
            : 2.5,
          ...(s.pixels == null &&
          s.effect === '渐隐' &&
          s.style === '单线' &&
          s.width === 0.95 &&
          s.color === colors[0]
            ? { effect: '细线', color: colors[4] }
            : {}),
        }
    } catch {}
    return defaults
  })
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify({ ...look, positionVersion: 2 }))
    } catch {}
  }, [look])
  return [look, setLook] as const
}

export function Appearance({
  legacy,
  shift,
  value: v,
  change,
  close,
  models,
  status,
}: {
  legacy: boolean
  shift?: number
  models: Model[]
  status: string
  value: Look
  change: (v: Look) => void
  close: () => void
}) {
  const update = (part: Partial<Look>) => change({ ...v, ...part })
  const selected = models.find((m) => m.key === v.model)
  function toggle(
    k: 'align' | 'driver' | 'marker' | 'dof' | 'closeUp',
    label: string,
  ) {
    return (
      <div className="ml-title">
        <b>{label}</b>
        <button
          role="switch"
          aria-label={label}
          aria-checked={v[k]}
          onClick={() => update({ [k]: !v[k] })}
        />
      </div>
    )
  }
  function options(
    k: 'kart' | 'style' | 'effect' | 'smoothing',
    values: readonly string[],
  ) {
    return (
      <div className="ml-options">
        {values.map((label) => (
          <button
            key={label}
            aria-pressed={v[k] === label && !(k === 'kart' && selected)}
            onClick={() =>
              update(
                k === 'kart'
                  ? { kart: label as Look['kart'], model: '' }
                  : { [k]: label },
              )
            }
          >
            {k === 'kart' && (
              <svg viewBox="0 0 96 46" width="84" height="40" aria-hidden>
                <g fill="none" stroke="#8493a0" strokeWidth="3">
                  {label === '娱乐车' ? (
                    <rect x="7" y="5" width="82" height="36" rx="14" />
                  ) : (
                    <path d="M23 10V36M72 10V36M24 23H73" />
                  )}
                </g>
                {[20, 66].map((x) => (
                  <g key={x} fill="#0b1017" stroke="#637080">
                    <rect x={x} y="6" width="13" height="9" rx="2" />
                    <rect x={x} y="31" width="13" height="9" rx="2" />
                  </g>
                ))}
                <g fill={label === '娱乐车' ? '#ff823b' : '#36d7cf'}>
                  <path d="M13 13H19L37 19H65V27H37L19 33H13Z" />
                  <rect x="37" y="7" width="25" height="7" rx="3" />
                  <rect x="37" y="32" width="25" height="7" rx="3" />
                </g>
                <circle cx="50" cy="23" r="7" fill="white" />
                <path d="M46 19V27" stroke="#253044" strokeWidth="4" />
              </svg>
            )}
            {label}
          </button>
        ))}
      </div>
    )
  }
  function slider(
    k: 'pixels' | 'width' | 'seconds' | 'opacity',
    label: string,
    min: number,
    max: number,
    step: number,
    unit: string,
  ) {
    return (
      <label>
        <span>{label}</span>
        <input
          aria-label={label}
          type="range"
          min={min}
          max={max}
          step={step}
          style={{
            background:
              'linear-gradient(to right,#0a84ff ' +
              ((v[k] - min) / (max - min)) * 100 +
              '%,#56565c 0)',
          }}
          value={v[k]}
          onChange={(e) => update({ [k]: Number(e.target.value) })}
        />
        <output>
          {v[k]} {unit}
        </output>
      </label>
    )
  }
  return (
    <div
      className="ml-appearance"
      id="ml-appearance"
      role="region"
      aria-label="车辆与尾迹"
    >
      <div className="ml-title">
        <b>车辆与尾迹</b>
        <button onClick={() => change(defaults)}>恢复默认</button>
        <button aria-label="关闭设置" onClick={close}>
          ×
        </button>
      </div>
      {options('kart', karts)}
      {models.length > 0 && (
        <div className="ml-lab">
          <label>
            本机展厅
            <select
              aria-label="展厅车模"
              value={selected?.key ?? ''}
              onChange={(e) => update({ model: e.target.value })}
            >
              <option value="">使用上方简化车模</option>
              {models.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          {selected?.key === 'mod' && (
            <div className="ml-kits">
              {[9, 0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
                <button
                  key={i}
                  aria-pressed={(v.kit ?? 3) === i}
                  onClick={() => update({ kit: i })}
                >
                  {kits[i]}
                </button>
              ))}
            </div>
          )}
          {selected && (
            <small>
              {selected.url ? (
                <a href={selected.url} target="_blank" rel="noreferrer">
                  {selected.by} ↗
                </a>
              ) : (
                selected.by
              )}{' '}
              {selected.license} · 仅限本机
            </small>
          )}
          {status && <small role="status">{status}</small>}
        </div>
      )}
      {selected && !supportsDriver(selected.key) ? (
        <small>此模型保留原有座舱，无法添加车手</small>
      ) : (
        <>
          {toggle('driver', '显示车手')}
          {v.driver && (
            <div className="ml-paints">
              {(['helmet', 'suit'] as const).map((k, i) => (
                <label key={k}>
                  {i ? '赛车服' : '头盔'}
                  <input
                    type="color"
                    value={v[k]}
                    onChange={(e) => update({ [k]: e.target.value })}
                  />
                </label>
              ))}
            </div>
          )}
        </>
      )}
      {toggle('closeUp', '跟车特写')}
      {toggle('dof', '近景虚化')}
      {toggle('marker', '远景车速标签')}
      <div className="ml-title">
        <b>行车线</b>
        <small>仅影响三维回放</small>
      </div>
      {legacy && (
        <>
          {toggle('align', '旧版多圈位置校正')}
          <small>
            {!v.align
              ? '独立定位 · 不随其他圈变化'
              : shift == null
                ? '保留原定位 · 至少需要 5 圈有效数据'
                : '本圈估算平移 ' + shift.toFixed(2) + ' m · 仅供复盘'}
          </small>
        </>
      )}
      {options('smoothing', ['原始', '平滑', '柔顺'])}
      <div className="ml-title">
        <b>尾迹</b>
        <button
          role="switch"
          aria-label="显示尾迹"
          aria-checked={v.enabled}
          onClick={() => update({ enabled: !v.enabled })}
        >
          {v.enabled ? '已开启' : '已关闭'}
        </button>
      </div>
      <fieldset disabled={!v.enabled}>
        {options('style', styles)}
        {options('effect', effects)}
        <div className="ml-swatches">
          {colors.map((color, i) => (
            <button
              key={color}
              aria-label={['橙色', '青色', '蓝色', '紫色', '红色', '白色'][i]}
              aria-pressed={v.color === color}
              style={{ background: color }}
              onClick={() => update({ color })}
            />
          ))}
        </div>
        {v.effect === '细线'
          ? slider('pixels', '线宽', 1, 6, 0.25, 'px')
          : slider('width', '粗细', 0.2, 2, 0.05, 'm')}
        {slider('seconds', '时长', 0.5, 10, 0.5, 's')}
        {slider('opacity', '不透明度', 10, 100, 5, '%')}
      </fieldset>
    </div>
  )
}

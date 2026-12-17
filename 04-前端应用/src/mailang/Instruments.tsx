import { memo, useMemo } from 'react'
import { pixel, road } from './model'
import type { Sample } from '../types'

const icons = {
  back: 'M15 5l-7 7 7 7',
  map: 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z M9 3v15m6-12v15',
  camera: 'M4 6h10q2 0 2 2v8q0 2-2 2H4q-2 0-2-2V8q0-2 2-2Z M16 10l6-3v10l-6-3',
  chart: 'M3 4v16h18 M5 14l5-6 4 5 7-8',
  settings: 'M3 6h4m4 0h10M3 12h11m4 0h3M3 18h5m4 0h9 M7 4v4m10 2v4m-7 2v4',
  expand: 'M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6',
  restore: 'M10 4v6H4m16 0h-6V4m0 16v-6h6M4 14h6v6',
  prev: 'M5 5v14M19 5L8 12l11 7Z',
  next: 'M19 5v14M5 5l11 7-11 7Z',
  play: 'M6 4L20 12 6 20Z',
  pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
  trail: 'M2 18C7 18 6 6 12 6s4 12 10 12',
  target:
    'M12 2v4m0 12v4M2 12h4m12 0h4M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  cube: 'M12 2l9 5v10l-9 5-9-5V7z M3 7l9 5 9-5m-9 5v10',
  sound: 'M3 9h4l5-4v14l-5-4H3zM16 9q3 3 0 6m3-9q6 6 0 12',
  mute: 'M3 9h4l5-4v14l-5-4H3zM16 10l5 5m0-5l-5 5',
}
export function Icon({ name }: { name: keyof typeof icons }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      aria-hidden
      fill={name === 'play' || name === 'pause' ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path d={icons[name]} />
    </svg>
  )
}
const route = 'M' + road.map(([x, y]) => x + ' ' + y).join('L') + 'Z'
export function MiniMap({
  sample,
  shift,
}: {
  sample?: Sample
  shift?: { x: number; y: number }
}) {
  const [u, v] = sample ? pixel(sample) : [0, 0]
  const x = u - 15 * (shift?.x ?? 0),
    y = v - 15 * (shift?.y ?? 0)
  return (
    <svg className="ml-mini" viewBox="0 0 4096 2250" aria-label="赛道位置">
      <path
        d={route}
        fill="none"
        stroke="#eee"
        strokeWidth="108"
        strokeLinejoin="round"
      />
      <path
        d={route}
        fill="none"
        stroke="#4e5055"
        strokeWidth="54"
        strokeLinejoin="round"
      />
      <path d="M1435 1770v285" stroke="#ff7466" strokeWidth="72" />
      {sample && (
        <circle
          cx={x}
          cy={y}
          r="117"
          fill="#0a84ff"
          stroke="white"
          strokeWidth="47"
        />
      )}
    </svg>
  )
}
const Cloud = memo(({ samples }: { samples: Sample[] }) => {
  const dots = useMemo(
    () =>
      samples.map((s, i) => (
        <circle key={i} cx={s.gLat * 36} cy={-s.gLong * 36} r="1.35" />
      )),
    [samples],
  )
  return (
    <g fill="#82bfff" opacity=".62">
      {dots}
    </g>
  )
})
export function GPlot({
  samples,
  sample,
}: {
  samples: Sample[]
  sample: Sample
}) {
  return (
    <svg
      className="ml-gplot"
      viewBox="-62 -62 124 124"
      aria-label="横纵向 G 值分布"
    >
      <defs>
        <clipPath id="ml-limit">
          <circle r="54" />
        </clipPath>
      </defs>
      <g fill="none" stroke="#49494d" strokeWidth=".65">
        <circle r="54" />
        <circle r="36" />
        <circle r="18" />
        <path d="M-56 0H56M0-56V56" />
      </g>
      <g clipPath="url(#ml-limit)">
        <Cloud samples={samples} />
      </g>
      <text x="4" y="-39" fill="#aaaab2" fontSize="8">
        1G
      </text>
      <circle
        cx={
          (sample.gLat * 36) /
          Math.max(1, Math.hypot(sample.gLat, sample.gLong) / 1.5)
        }
        cy={
          (-sample.gLong * 36) /
          Math.max(1, Math.hypot(sample.gLat, sample.gLong) / 1.5)
        }
        r="4"
        fill="#ffcb54"
        stroke="#fff"
        strokeWidth="1.5"
      />
    </svg>
  )
}

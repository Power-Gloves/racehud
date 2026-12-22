import { inertia } from '../themes/inertia'
import { memo, useMemo } from 'react'
import type { Point } from '../tracks/coordinates'
import type { Sample } from '../types'

const icons = {
  folder: 'M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M3 10h18',
  compare: 'M3 5h7v14H3z M14 5h7v14h-7z',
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
export function MiniMap({
  track,
  position,
  second,
}: {
  track: { sections: readonly Point[] }
  second?: { x: number; z: number }
  position?: { x: number; z: number }
}) {
  const route = useMemo(
    () => 'M' + track.sections.map((p) => p.x + ' ' + p.y).join('L') + 'Z',
    [track],
  )
  const [a, b] = track.sections,
    angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI
  const bounds = useMemo(() => {
    const x = track.sections.map((p) => p.x),
      y = track.sections.map((p) => p.y)
    return [
      Math.min(...x) - 12,
      Math.min(...y) - 12,
      Math.max(...x) - Math.min(...x) + 24,
      Math.max(...y) - Math.min(...y) + 24,
    ].join(' ')
  }, [track])
  return (
    <svg className="ml-mini" viewBox={bounds} aria-label="赛道位置">
      <path
        d={route}
        fill="none"
        stroke="#eee"
        strokeWidth="7.2"
        strokeLinejoin="round"
      />
      <path
        d={route}
        fill="none"
        stroke="#4e5055"
        strokeWidth="3.6"
        strokeLinejoin="round"
      />
      <path
        d="M0 -9V9"
        transform={`translate(${a.x} ${a.y}) rotate(${angle})`}
        stroke="#ff7466"
        strokeWidth="4.8"
      />
      {second && (
        <circle
          cx={second.x}
          cy={second.z}
          r="10"
          fill="#ff902c"
          stroke="white"
          strokeWidth="2"
        />
      )}
      {position && (
        <circle
          cx={position.x}
          cy={position.z}
          r={second ? 5 : 7.8}
          fill="#0a84ff"
          stroke="white"
          strokeWidth={second ? 1.5 : 3.1}
        />
      )}
    </svg>
  )
}
const Cloud = memo(({ samples }: { samples: Sample[] }) => {
  const dots = useMemo(
    () =>
      samples.filter((_, i) => i % Math.ceil(samples.length / 5000) === 0).map((s, i) => {
        const { x, y } = inertia(s.gLat, s.gLong)
        return <circle key={i} cx={x * 36} cy={y * 36} r="1.35" />
      }),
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
  const { x, y } = inertia(sample.gLat, sample.gLong)
  const scale = 36 / Math.max(1, Math.hypot(x, y) / 1.5)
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
        cx={x * scale}
        cy={y * scale}
        r="4"
        fill="#ffcb54"
        stroke="#fff"
        strokeWidth="1.5"
      />
    </svg>
  )
}

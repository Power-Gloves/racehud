import './track-loading.css'

export default function TrackLoading({ label = '正在载入赛道' }: { label?: string }) {
  return (
    <div className="track-loading" role="status" aria-live="polite">
      <svg viewBox="0 0 320 164" aria-hidden="true" fill="none">
        <defs>
          <path id="loading-circuit" pathLength="100"
            d="M174 131H58C29 131 25 114 43 98L107 43C119 33 143 32 148 45C154 60 122 72 132 84C142 96 174 87 189 74L232 37C252 20 290 26 278 49L244 112C237 125 222 131 201 131Z" />
          <linearGradient id="loading-edge" x2="0" y2="1">
            <stop stopColor="#6997c8" />
            <stop offset="1" stopColor="#c2e1ff" />
          </linearGradient>
        </defs>
        <g transform="rotate(-8 160 82)" strokeLinejoin="round">
          <use href="#loading-circuit" y="5" stroke="#091426" strokeWidth="16" />
          <use href="#loading-circuit" stroke="url(#loading-edge)" strokeWidth="15" />
          <use href="#loading-circuit" stroke="#132e4d" strokeWidth="12" />
          <use href="#loading-circuit" stroke="#5598db" strokeWidth="1" strokeDasharray="0.8 0.85" />
          <path d="M174 124v14m3-14v14" stroke="#fff" strokeWidth="3" strokeDasharray="3 3" />
          <path d="M177 124v14" stroke="#132e4d" strokeWidth="3" strokeDasharray="3 3" />
          <g className="track-loading-car" strokeLinecap="round">
            <use href="#loading-circuit" stroke="#168aff" strokeWidth="6" strokeDasharray="16 84" strokeDashoffset="-68" />
            <use href="#loading-circuit" stroke="#70dcff" strokeWidth="4" strokeDasharray="7 93" strokeDashoffset="-77" />
            <use href="#loading-circuit" stroke="white" strokeWidth="9" strokeDasharray=".01 99.99" strokeDashoffset="-84" />
          </g>
        </g>
      </svg>
      <strong aria-hidden="true">RACE<span>HUD</span></strong>
      <span>{label}</span>
    </div>
  )
}

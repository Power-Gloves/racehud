import type { ReactNode } from 'react'
import './mode-header.css'

type Mode = 'work' | 'track' | 'compare'
type Props = {
  active: Mode
  context?: ReactNode
  children?: ReactNode
  work?: () => void
  track?: () => void
  compare?: () => void
  trackTitle?: string
  compareTitle?: string
}

// 三个入口固定占位，未导入素材时也保持位置不变。
export function ModeHeader({ active, context, children, trackTitle, compareTitle, ...actions }: Props) {
  const modes = [
    ['work', '工作台', undefined],
    ['track', '三维复盘', trackTitle],
    ['compare', '对比分析', compareTitle],
  ] as const
  return (
    <header className="rh-top">
      <div className="rh-context">
        <h1>RACE<span>HUD</span></h1>
        {context}
      </div>
      <nav className="rh-modes" aria-label="工作模式">
        {modes.map(([key, name, title]) => (
          <button key={key} type="button" aria-current={key === active ? 'page' : undefined}
            disabled={!actions[key]} title={title} onClick={actions[key]}>
            {name}
          </button>
        ))}
      </nav>
      <div className="rh-tools">{children}</div>
    </header>
  )
}

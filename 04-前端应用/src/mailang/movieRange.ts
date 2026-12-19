import type { Run, Layout } from '../tracks/sessions'
import { device } from '../tracks/sessions'
import { prepareReplay } from './replay'
import type { Smoothing } from './path'

// 保留精确过线点和目标圈的校准，只为导出扩展轨迹，计时轴仍是原来的一圈。
export function extendRun(run: Run, layout: Layout, mode: Smoothing) {
  const { driver, item } = run
  const { startT, endT } = item.lap
  const samples = [
    ...driver.samples.filter(s => s.t >= startT - 31000 && s.t < startT),
    ...item.samples,
    ...driver.samples.filter(s => s.t > endT && s.t <= endT + 31000),
  ]
  const path = prepareReplay(samples, layout, undefined, device(driver, layout, item.lap)).path(mode)
  return { ...run, item: { ...item, samples }, path }
}

export function movieMargins(pair: Run[], distance: boolean) {
  const limit = Math.max(...pair.map(r => r.axis.duration))
  const available = pair.map(({ item: { lap }, path, axis }) => {
    const start = path(lap.startT)?.start ?? lap.startT
    const end = path(lap.endT)?.end ?? lap.endT
    // 时间同步时先冲线的车还要继续跑到另一辆车冲线。
    const extra = distance ? 0 : limit - axis.duration
    return { before: (lap.startT - start) / 1000, after: (end - lap.endT) / 1000 - extra }
  })
  const common = (key: 'before' | 'after') =>
    Math.max(0, Math.floor(Math.min(30, ...available.map(a => a[key])) * 1000 + 1e-6) / 1000)
  return { before: common('before'), after: common('after') }
}

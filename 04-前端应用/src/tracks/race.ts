import { eventMs, type Run } from './sessions'
export type Grid = { runs: Run[]; first: number }[]
// 用户为每位车手指定同一比赛圈次的起始过线。只在共同有记录的时间内排名。
export function race(grid: Grid) {
  if (grid.length < 2)
    return { error: '请先从车手管理导入另一位车手的同场日志。' } as const
  if (grid.some(({ runs, first }) => !Number.isInteger(first) || !runs[first]))
    return { error: '未找到有效比赛起始圈' } as const
  const cars = grid.map(({ runs, first }, index) => {
    const driver = runs[0].driver
    const legs = runs.slice(first).map((r, i) => ({
      r: r.racePath
        ? { ...r, path: r.racePath, axis: r.raceAxis ?? r.axis }
        : r,
      start: eventMs(driver, r.item.lap.startT),
      end: eventMs(driver, r.item.lap.endT),
      lap: i,
    }))
    // 断采丢圈后无法可靠判断已完成的圈数，保留断点之前的连续片段。
    const gap = legs.findIndex(
      (l, i) => i > 0 && Math.abs(l.start - legs[i - 1].end) > 1,
    )
    if (gap >= 0) legs.splice(gap)
    return { driver, legs, index }
  })
  if (
    cars.some(
      (c) =>
        c.driver.relativeTime ||
        c.driver.samples[0].t < 946684800000 ||
        !Number.isFinite(c.legs[0].start) ||
        c.legs[0].start > 8640000000000000,
    )
  )
    return {
      error: '日志缺少可核对的日期或 UTC 时间，无法按比赛时间回放。',
    } as const
  const start = Math.max(...cars.map((c) => c.legs[0].start))
  const end = Math.min(...cars.map((c) => c.legs[c.legs.length - 1].end))
  if (end - start < 1000)
    return {
      error: '所选记录没有共同连续的比赛时间，请检查日期、起始圈和设备时钟。',
    } as const
  const duration = (end - start) / 1000
  function state(sec: number) {
    const utc = start + Math.min(duration, Math.max(0, sec)) * 1000
    return cars.map(({ legs, index, driver }) => {
      const l = legs.find((l) => l.end > utc) ?? legs[legs.length - 1]
      const elapsed = ((utc - l.start) / (l.end - l.start)) * l.r.axis.duration
      const meters = l.lap * l.r.axis.length + l.r.axis.distanceAt(elapsed)
      return {
        driver,
        index,
        run: l.r,
        lap: l.lap,
        meters,
        time: l.r.item.lap.startT + elapsed * 1000,
      }
    })
  }
  const rank = (sec: number) => state(sec).sort((a, b) => b.meters - a.meters)
  return {
    duration,
    start,
    end,
    state,
    rank,
    truncated: cars.some(
      (c, i) => c.legs.length < grid[i].runs.length - grid[i].first,
    ),
  }
}
// 连续 0.6 秒且领先至少 2 米才确认顺序变化，抑制并排行驶时的抖动。
export function passes(
  r: Extract<ReturnType<typeof race>, { duration: number }>,
) {
  const events: { at: number; winner: number; other: number }[] = []
  const duels = new Map<string, { leader: number; since?: number }>()
  for (let k = 0; k <= r.duration * 5; k++) {
    const at = k / 5,
      rows = r.state(at)
    rows.forEach((a, i) => {
      for (let j = i + 1; j < rows.length; j++) {
        const key = i + '-' + j,
          d = a.meters - rows[j].meters
        const prev = duels.get(key)
        if (Math.abs(d) < 2) {
          if (prev) prev.since = undefined
          continue
        }
        const leader = d > 0 ? i : j
        if (!prev || prev.leader === leader) duels.set(key, { leader })
        else if (prev.since == null) prev.since = at
        else if (at - prev.since >= 0.599999) {
          events.push({ at: prev.since, winner: leader, other: prev.leader })
          duels.set(key, { leader })
        }
      }
    })
  }
  return events
}

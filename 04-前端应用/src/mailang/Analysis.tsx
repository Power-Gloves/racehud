import { memo } from 'react'
import type { Run, Layout } from '../tracks/sessions'
import type { review, Sector } from '../tracks/sectors'
const sign = (v: number) =>
  Math.abs(v) < 0.0005 ? '0.000' : (v > 0 ? '+' : '') + v.toFixed(3)
const fields = [
  ['time', '用时', 's', 3],
  ['entry', '入口速度', 'km/h', 1],
  ['apex', '中点速度', 'km/h', 1],
  ['min', '最低速度', 'km/h', 1],
  ['exit', '出口速度', 'km/h', 1],
  ['meters', '行车线', 'm', 1],
  ['slow', '减速起点 ≈', 'm', 0],
  ['fast', '加速起点 ≈', 'm', 0],
] as const
type Data = ReturnType<typeof review>
function report(data: Data, pair: Run[], title: string) {
  const lines = [
    title + ' · 双车复盘',
    ...pair.map(
      (r, i) =>
        (i ? 'B' : 'A') +
        '  ' +
        r.driver.name +
        ' 第 ' +
        r.item.lap.lapNum +
        ' 圈  ' +
        r.axis.duration.toFixed(3) +
        ' s，理论最佳 ' +
        data.theory[i].toFixed(3) +
        ' s',
    ),
    '整圈 Δ B − A  ' +
      sign(pair[1].axis.duration - pair[0].axis.duration) +
      ' s',
    '正值表示 B 耗时更长。理论最佳为同一车手各段最短用时之和。弯号由几何估算。加减速点为基于速度变化估算的沿程，非踏板读数。',
    '',
  ]
  for (const i of [0, 1]) {
    const loss = data.rows
      .filter((r) => (i ? r.delta >= 0.0005 : r.delta <= -0.0005))
      .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))[0]
    if (loss)
      lines.push(
        (i ? 'B' : 'A') +
          ' 损失最大路段  ' +
          loss.s.name +
          ' ' +
          loss.s.direction +
          '  ' +
          Math.abs(loss.delta).toFixed(3) +
          ' s',
      )
  }
  for (const { s, a, b, delta } of data.rows) {
    lines.push(
      '',
      s.name +
        ' ' +
        s.direction +
        '  ' +
        s.start.toFixed(1) +
        '–' +
        s.end.toFixed(1) +
        ' m    Δ ' +
        sign(delta) +
        ' s',
    )
    for (const [key, label, unit, n] of fields)
      lines.push(
        label +
          ' (' +
          unit +
          ')    A ' +
          (a[key]?.toFixed(n) ?? '—') +
          '    B ' +
          (b[key]?.toFixed(n) ?? '—'),
      )
  }
  const link = document.createElement('a')
  link.href = URL.createObjectURL(
    new Blob(['\uFEFF' + lines.join('\r\n')], {
      type: 'text/plain;charset=utf-8',
    }),
  )
  link.download = title + '-双车复盘.txt'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 5000)
}
export const Analysis = memo(function Analysis({
  data,
  pair,
  layout,
  selected,
  select,
  loop,
  repeat,
  sort,
  order,
  close,
}: {
  data: Data
  pair: Run[]
  layout: Layout
  selected?: Sector
  select: (s?: Sector) => void
  loop: boolean
  repeat: (v: boolean) => void
  sort: number
  order: (v: number) => void
  close: () => void
}) {
  const row = data.rows.find((r) => r.s === selected)
  const rows = sort
    ? [...data.rows].sort((a, b) => sort * (a.delta - b.delta))
    : data.rows
  const max = Math.max(0.001, ...rows.map((r) => Math.abs(r.delta)))
  const { sections } = layout.track
  const xs = sections.map((p) => p.x),
    ys = sections.map((p) => p.y)
  return (
    <div className="rh-panel">
      <header>
        <h2>分段复盘</h2>
        <button onClick={() => report(data, pair, layout.track.name)}>
          下载报告
        </button>
        <button onClick={close}>返回对比</button>
      </header>
      <div className="rh-pair">
        {pair.map((r, i) => (
          <div key={i}>
            <b>
              {i ? 'B' : 'A'} · {r.driver.name}　L{r.item.lap.lapNum}
            </b>
            <strong>{r.axis.duration.toFixed(3)} s</strong>
            <small>理论最佳 {data.theory[i].toFixed(3)} s</small>
          </div>
        ))}
      </div>
      {row ? (
        <>
          <div className="rh-actions">
            <button onClick={() => select()}>全部分段</button>
            <b>
              {row.s.name} · {row.s.direction}
            </b>
            <button aria-pressed={loop} onClick={() => repeat(!loop)}>
              循环 ±3 秒
            </button>
          </div>
          <small>
            沿程 {row.s.start.toFixed(1)} – {row.s.end.toFixed(1)} m
          </small>
          <table>
            <thead>
              <tr>
                <th>指标</th>
                <th>A</th>
                <th>B</th>
                <th>B − A</th>
              </tr>
            </thead>
            <tbody>
              {fields.map(([key, label, unit, n]) => {
                const a = row.a[key],
                  b = row.b[key]
                return (
                  <tr key={key}>
                    <td>
                      {label} <small>{unit}</small>
                    </td>
                    <td>{a?.toFixed(n) ?? '—'}</td>
                    <td>{b?.toFixed(n) ?? '—'}</td>
                    <td>
                      {a == null || b == null
                        ? '—'
                        : (b > a ? '+' : '') + (b - a).toFixed(n)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <small>
            弯心按累计转角中点估算。加减速起点为速度变化推算的沿程，非踏板读数。
          </small>
          <div className="rh-chips">
            {data.rows.map((r) => (
              <button
                key={r.s.name}
                aria-pressed={r === row}
                onClick={() => select(r.s)}
              >
                {r.s.name}
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <svg
            className="rh-turns"
            viewBox={[
              Math.min(...xs) - 16,
              Math.min(...ys) - 16,
              Math.max(...xs) - Math.min(...xs) + 32,
              Math.max(...ys) - Math.min(...ys) + 32,
            ].join(' ')}
          >
            <path
              d={'M' + sections.map((p) => p.x + ' ' + p.y).join('L') + 'Z'}
              fill="none"
              stroke="#77777d"
              strokeWidth="5"
            />
            {data.rows
              .filter((r) => r.s.name.startsWith('T'))
              .map(({ s, delta }) => (
                <g
                  key={s.name}
                  transform={'translate(' + s.x + ' ' + s.y + ')'}
                  onClick={() => select(s)}
                >
                  <circle r="7.8" fill={delta > 0 ? '#ff983f' : '#58aaff'} />
                  <text
                    y="2.6"
                    fontSize="7.6"
                    fontWeight="700"
                    textAnchor="middle"
                  >
                    {s.name}
                  </text>
                </g>
              ))}
          </svg>
          <div className="rh-chips">
            {['赛道顺序', 'A 损失', 'B 损失'].map((x, i) => (
              <button
                key={x}
                aria-pressed={[0, 1, -1][i] === sort}
                onClick={() => order([0, 1, -1][i])}
              >
                {x}
              </button>
            ))}
          </div>
          <small>
            整圈 Δ B − A　{sign(pair[1].axis.duration - pair[0].axis.duration)}{' '}
            s · 正值为 B 更慢
          </small>
          {rows
            .filter((r) => !sort || sort * r.delta <= -0.0005)
            .map(({ s, delta }) => (
              <button className="rh-row" key={s.name} onClick={() => select(s)}>
                <b>
                  {s.name}　{s.direction}
                </b>
                <i
                  style={{
                    width: (Math.abs(delta) / max) * 100 + '%',
                    background: delta > 0 ? '#ff993e' : '#53aaff',
                  }}
                />
                <span>{sign(delta)} s</span>
              </button>
            ))}
          {sort !== 0 && !rows.some((r) => sort * r.delta <= -0.0005) && (
            <small>该车没有用时更长的分段</small>
          )}
          <small>
            弯号根据赛道几何自动生成。理论最佳取该车手各段最短用时之和。
          </small>
        </>
      )}
    </div>
  )
})

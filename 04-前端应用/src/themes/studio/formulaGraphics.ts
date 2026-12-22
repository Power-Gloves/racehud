import { condensed, rect } from './graphics'

export type C = CanvasRenderingContext2D
export const red = '#ff1e30',
  orange = '#ff8500',
  mint = '#42f9dc',
  gold = '#ffdc2a'
export const black = '#080b10',
  white = '#fff',
  navy = '#06143a'
export const heavy = '"Arial Black", "Arial", sans-serif'
export const light = '"Segoe UI", system-ui, sans-serif'
export const narrow = condensed
export const rad = Math.PI / 180
const normal = 'Bahnschrift, "Microsoft YaHei", sans-serif'

export function label(
  c: C,
  value: string,
  x: number,
  y: number,
  size: number,
  maxWidth: number,
  color = white,
  family = normal,
  slant = 0,
  align: CanvasTextAlign = 'center',
) {
  c.save()
  c.translate(x, y)
  if (slant) c.transform(1, 0, Math.tan(slant * rad), 1, 0, 0)
  const weight = family === light ? 350 : family === heavy ? 900 : 600
  c.font = weight + ' ' + size + 'px ' + family
  c.textAlign = align
  c.textBaseline = 'alphabetic'
  c.fillStyle = color
  c.fillText(value, 0, 0, maxWidth)
  c.restore()
}

export type Paint = string | CanvasGradient
export function fade(c: C, x: number, y: number, dx: number, dy: number, ...colors: string[]) {
  const grad = c.createLinearGradient(x, y, x + dx, y + dy)
  colors.forEach((color, i) => grad.addColorStop(i / (colors.length - 1), color))
  return grad
}
export function shape(c: C, d: string, fill: Paint, edge?: Paint, width = 1) {
  const p = new Path2D(d)
  c.fillStyle = fill
  c.fill(p)
  if (edge) {
    c.strokeStyle = edge
    c.lineWidth = width
    c.stroke(p)
  }
}
export function disc(c: C, x: number, y: number, r: number, paint: Paint) {
  c.beginPath()
  c.arc(x, y, r, 0, Math.PI * 2)
  c.fillStyle = paint
  c.fill()
}
// 仪表刻度从正上方开始，顺时针为正。
export function arc(c: C, r: number, a: number, b: number, color: Paint, width: number) {
  c.beginPath()
  c.arc(0, 0, r, (a - 90) * rad, (b - 90) * rad, b < a)
  c.strokeStyle = color
  c.lineWidth = width
  c.stroke()
}
export function ticks(
  c: C,
  n: number,
  r: number,
  start: number,
  end: number,
  long: number,
  short: number,
  color: string,
  step: number,
  width = 2,
) {
  c.save()
  c.rotate(start * rad)
  for (let i = 0; i <= n; i++) {
    const major = i % step === 0
    const w = major ? width * 1.6 : width
    rect(c, -w / 2, -r, w, major ? long : short, color)
    c.rotate(((end - start) * rad) / n)
  }
  c.restore()
}
export function tricolor(c: C, x: number, y: number, width: number, height: number) {
  for (const [i, color] of ['#14ba6c', white, '#fa263a'].entries())
    rect(c, x + (i * width) / 3, y, width / 3, height, color)
}

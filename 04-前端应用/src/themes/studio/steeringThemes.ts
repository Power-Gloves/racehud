import type { Theme, HudFrame } from '../types'
import { steeringAngle } from '../steering'
import { stats } from '../stats'
import { design, gforce, line, map, mono, rect, text, trace, values, white, condensed } from './graphics'

type C = CanvasRenderingContext2D
type Dial = ReturnType<typeof values> & {
  angle: number | null
  reading: string
  speedFraction: number
  load: string
}
const tau = 2 * Math.PI
const red = '#ff4439',
  mint = '#52f3db',
  gold = '#ffc36d',
  cream = '#fff1cd',
  grey = '#b5c4d2'
const dark = '#0a0e15e8'

function disc(c: C, x: number, y: number, r: number, fill: string | CanvasGradient) {
  c.beginPath()
  c.arc(x, y, r, 0, tau)
  c.fillStyle = fill
  c.fill()
}
function arc(c: C, r: number, start: number, end: number, w: number, color: string | CanvasGradient) {
  c.beginPath()
  c.arc(0, 0, r, start, end)
  c.strokeStyle = color
  c.lineWidth = w
  c.stroke()
}
function shade(c: C, x: number, y: number, w: number, h: number, radius: number, fill = dark) {
  c.beginPath()
  c.roundRect(x, y, w, h, radius)
  c.fillStyle = fill
  c.fill()
  c.strokeStyle = '#ffffff36'
  c.lineWidth = 1.5
  c.stroke()
}
function wheel(c: C, x: number, y: number, radius: number, angle: number | null, accent: string) {
  c.save()
  c.translate(x, y)
  c.scale(radius / 100, radius / 100)
  if (angle == null) c.globalAlpha = 0.4
  c.rotate(((angle ?? 0) * Math.PI) / 180)
  const vintage = accent === gold
  const metal = c.createLinearGradient(0, -30, 0, 80)
  metal.addColorStop(0, vintage ? '#fff4d0' : '#b6c5d6')
  metal.addColorStop(0.4, vintage ? '#ac885d' : '#455263')
  metal.addColorStop(1, vintage ? '#614832' : '#18212e')
  c.lineCap = 'round'
  for (const direction of [-1.54, 1.54, Math.PI]) {
    c.save()
    c.rotate(direction)
    c.beginPath()
    c.moveTo(-20, -18)
    c.lineTo(-10, -85)
    c.lineTo(10, -85)
    c.lineTo(20, -18)
    c.lineTo(0, 8)
    c.closePath()
    c.fillStyle = metal
    c.fill()
    for (const d of [44, 61]) disc(c, 0, -d, 5, '#111720')
    c.restore()
  }
  arc(c, 87, 0, tau, 26, '#05080e')
  arc(c, 87, 0, tau, 20, vintage ? '#854526' : '#384454')
  arc(c, 87, 0, tau, 14, vintage ? '#ac6433' : '#18202c')
  arc(c, 98, 0, tau, 2, vintage ? cream : '#adbccc')
  for (const a of [0, Math.PI]) {
    arc(c, 87, a - 0.43, a + 0.43, 25, '#090c12')
    arc(c, 87, a - 0.4, a + 0.4, 18, '#293342')
    for (let i = -3; i <= 3; i++) arc(c, 87, a + 0.1 * i, a + 0.1 * i + 0.01, 6, '#141b27')
  }
  c.lineCap = 'butt'
  arc(c, 87, -1.67, -1.47, 24, accent)
  disc(c, 0, 0, 30, '#060810')
  disc(c, 0, 0, 26, metal)
  disc(c, 0, 0, 21, '#121821')
  for (let i = -1; i <= 1; i++) {
    const dx = i * 8
    line(c, dx - 3, 7, dx + 3, -7, accent, 5)
  }
  c.restore()
}

function theme(id: string, name: string, accent: string, draw: (c: C, f: HudFrame, d: Dial) => void): Theme {
  return {
    id,
    name,
    preview: { accent, bg: dark, border: accent, text: white },
    drawHud(c, f) {
      design(c, f, () => {
        const v = values(f)
        const angle = steeringAngle(f)
        const degrees = Math.round(angle ?? 0)
        const reading =
          angle == null ? '—' : (degrees < 0 ? 'L ' : degrees > 0 ? 'R ' : '') + Math.abs(degrees) + '°'
        const { track, top } = stats(f.samples)
        const speedFraction = Math.min(1, Math.max(0, (f.current?.speed || 0) / top))
        const g = f.current && Math.hypot(f.current.gLat, f.current.gLong)
        const load = g != null && Number.isFinite(g) ? g.toFixed(2) + ' G' : '—'
        const fade = c.createLinearGradient(0, 730, 0, 1080)
        fade.addColorStop(0, '#05091100')
        fade.addColorStop(1, '#050911b8')
        rect(c, 0, 730, 1920, 350, fade)
        map(c, { ...f, samples: track }, 65, 62, 252, 144, accent)
        draw(c, f, { ...v, angle, reading, speedFraction, load })
      })
    },
  }
}

// 斜切计时牌，底部左右分别放操舵和负荷。
const sprint = theme('sprint', '赤焰冲刺', red, (c, f, d) => {
  c.fillStyle = dark
  c.fill(new Path2D('M1320 50 H1860 V166 H1280 Z'))
  c.fillStyle = red
  c.fill(new Path2D('M1320 50 H1475 L1435 166 H1280 Z'))
  text(c, 'LAP', 1382, 88, 22, white, mono, 'center')
  text(c, d.lap, 1371, 148, 57, white, condensed, 'center')
  text(c, d.elapsed, 1825, 130, 57, white, mono, 'right')
  shade(c, 1506, 174, 354, 55, 7)
  text(c, 'BEST', 1530, 211, 23, grey, mono)
  text(c, d.best, 1830, 212, 32, white, mono, 'right')
  c.fillStyle = dark
  c.fill(new Path2D('M64 818 H568 L502 1026 H64 Z'))
  wheel(c, 158, 922, 68, d.angle, red)
  text(c, '模拟转角', 254, 864, 23, grey)
  text(c, d.reading, 508, 866, 33, white, mono, 'right')
  c.save()
  c.translate(338, 999)
  c.transform(1, 0, -0.15, 1, 0, 0)
  text(c, d.speed, 0, 0, 130, white, condensed, 'center')
  c.restore()
  text(c, d.unit, 489, 995, 24, white, mono, 'right')
  c.save()
  c.translate(66, 786)
  c.transform(1, 0, -0.32, 1, 0, 0)
  for (let i = 0; i < 28; i++)
    rect(c, i * 18, 0, 14, 22, i < d.speedFraction * 28 ? (i > 21 ? red : white) : '#ffffff45')
  c.restore()
  shade(c, 1442, 828, 418, 198, 18)
  gforce(c, f, 1544, 927, 74, white, 9)
  text(c, d.load, 1826, 911, 36, white, mono, 'right')
  line(c, 1654, 932, 1826, 932, '#ffffff38')
  text(c, 'Δ ' + d.delta, 1826, 987, 32, d.deltaColor, mono, 'right')
})

// 中置操舵，左右两翼在同一基线上显示速度与圈时。
const tide = theme('tide', '极光座舱', mint, (c, f, d) => {
  shade(c, 1300, 48, 562, 102, 51)
  text(c, 'BEST', 1346, 110, 24, mint, mono)
  text(c, d.best, 1530, 113, 31, white, mono, 'center')
  text(c, d.delta, 1822, 113, 30, d.deltaColor, mono, 'right')
  shade(c, 461, 854, 998, 160, 80, '#091723e0')
  text(c, d.speed, 625, 975, 108, white, condensed, 'center')
  text(c, d.unit, 728, 928, 24, mint, mono)
  for (let i = 0; i < 10; i++) rect(c, 723 + i * 10, 951, 6, 16, i < d.speedFraction * 10 ? mint : '#526271')
  text(c, 'LAP  ' + d.lap, 1130, 916, 25, mint, mono)
  text(c, d.elapsed, 1130, 972, 44, white, mono)
  c.save()
  c.translate(960, 924)
  c.scale(0.78, 0.78)
  disc(c, 0, 0, 152, '#08141ef5')
  arc(c, 143, Math.PI * 0.84, Math.PI * 2.16, 2, '#92e9ff61')
  for (let i = -10; i <= 10; i++) {
    c.save()
    c.rotate((i * Math.PI) / 18)
    line(c, 0, -141, 0, i % 5 ? -133 : -124, i % 5 ? '#98a9b6' : mint, i % 5 ? 2 : 4)
    c.restore()
  }
  const a = ((d.angle ?? 0) * Math.PI) / 180
  if (a) arc(c, 145, -Math.PI / 2 + Math.min(0, a), -Math.PI / 2 + Math.max(0, a), 8, mint)
  c.restore()
  wheel(c, 960, 905, 70, d.angle, mint)
  text(c, '模拟 ' + d.reading, 960, 1009, 27, mint, mono, 'center')
  gforce(c, f, 1748, 886, 94, mint, 9)
  shade(c, 1650, 993, 196, 49, 24)
  text(c, d.load, 1748, 1027, 29, white, mono, 'center')
  shade(c, 56, 867, 300, 150, 22)
  text(c, 'SPEED', 82, 906, 21, grey, mono)
  text(c, '8 s', 330, 906, 21, grey, mono, 'right')
  for (let i = 0; i < 3; i++) line(c, 82, 934 + i * 28, 330, 934 + i * 28, '#ffffff25')
  trace(c, f, 82, 922, 248, 70, mint)
})

// 奶油色表盘配木纹色方向盘。表针量程只随整节数据变化。
const touring = theme('touring', '经典巡航', gold, (c, f, d) => {
  shade(c, 1440, 52, 420, 160, 14, '#241c18ef')
  rect(c, 1460, 73, 6, 112, gold)
  text(c, 'LAP  ' + d.lap, 1492, 101, 26, cream, mono)
  text(c, d.delta, 1828, 101, 30, d.deltaColor, mono, 'right')
  text(c, d.elapsed, 1492, 178, 56, cream, mono)
  c.save()
  c.translate(232, 855)
  const rim = c.createLinearGradient(0, -168, 0, 168)
  rim.addColorStop(0, cream)
  rim.addColorStop(0.5, '#705746')
  rim.addColorStop(1, '#d2ae74')
  disc(c, 0, 0, 175, '#130f0ff2')
  disc(c, 0, 0, 169, rim)
  disc(c, 0, 0, 160, '#2d231d')
  disc(c, 0, 0, 154, cream)
  const max = Math.max(100, Math.ceil((stats(f.samples).top * (f.unit === 'mph' ? 0.621371 : 1)) / 50) * 50)
  const sweep = Math.PI * 1.36
  const start = -sweep / 2
  for (let i = 0; i <= 50; i++) {
    const a = start + (i * sweep) / 50
    c.save()
    c.rotate(a)
    line(c, 0, -146, 0, i % 5 ? -136 : -125, i >= 43 ? '#ce4025' : '#45392e', i % 5 ? 2 : 5)
    c.restore()
    if (i % 10 === 0)
      text(c, String((max * i) / 50), Math.sin(a) * 107, 7 - Math.cos(a) * 107, 22, '#322c28', mono, 'center')
  }
  c.save()
  c.rotate(start + (sweep * (Number(d.speed) || 0)) / max)
  c.fillStyle = '#dd3a1b'
  c.fill(new Path2D('M-6 15 L-2 -135 H2 L6 15 Z'))
  c.restore()
  disc(c, 0, 0, 14, '#392b21')
  disc(c, 0, 0, 6, gold)
  shade(c, -64, 38, 128, 64, 10, '#2b2521')
  text(c, d.speed, 0, 89, 54, cream, mono, 'center')
  text(c, d.unit, 0, 129, 22, '#382e26', mono, 'center')
  c.restore()
  shade(c, 452, 933, 391, 83, 12, '#241c18ed')
  text(c, 'BEST', 478, 985, 24, gold, mono)
  text(c, d.best, 817, 988, 37, cream, mono, 'right')
  disc(c, 1740, 889, 100, '#231d19ef')
  wheel(c, 1740, 889, 88, d.angle, gold)
  shade(c, 1628, 980, 224, 57, 12, '#231d19')
  text(c, '模拟 ' + d.reading, 1740, 1018, 29, cream, mono, 'center')
  gforce(c, f, 1492, 902, 76, gold, 9)
  text(c, d.load, 1492, 1026, 30, cream, mono, 'center')
})

export const steeringThemes = [sprint, tide, touring]

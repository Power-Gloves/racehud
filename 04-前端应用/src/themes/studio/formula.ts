import { stats } from '../stats'
import { steeringAngle } from '../steering'
import type { HudFrame, Theme } from '../types'
import { design, line, rect, values } from './graphics'
import { drawMap, drawInertia, kerbTheme, recentSpeed, speedCurve } from './kerb'
import {
  type C,
  arc,
  black,
  disc,
  fade,
  gold,
  heavy,
  label,
  light,
  mint,
  narrow,
  navy,
  orange,
  rad,
  red,
  shape,
  ticks,
  tricolor,
  white,
} from './formulaGraphics'
import { formulaWheel, type Livery } from './formulaWheel'

type Readings = ReturnType<typeof values>
type Dashboard = Readings & { angle: number | null; top: number; fraction: number }
const darkPanel = (c: C, h: number) => fade(c, 0, 0, 0, h, '#23262af7', '#06070bef')
const midnight = (c: C, w: number) => fade(c, 0, 0, w, 0, '#193685', '#081a48', '#061039')
const scarlet = (c: C, w: number) => fade(c, 0, 0, w, 0, '#fc1527', '#bc0012')
const papaya = (c: C, w: number) => fade(c, 0, 0, w, 0, '#ffa20d', '#ff6800')

function timer(c: C, id: Livery, v: Readings) {
  c.save()
  switch (id) {
    case 'rossa':
      c.translate(1479, 48)
      rect(c, 0, 0, 394, 82, darkPanel(c, 82))
      shape(c, 'M0 0H116L97 82H0Z', scarlet(c, 116))
      tricolor(c, 0, 0, 114, 5)
      label(c, 'LAP', 55, 29, 18, 69)
      label(c, v.lap, 50, 72, 49, 76, white, narrow, -7)
      label(c, v.elapsed, 250, 59, 55, 257, white, narrow, -6)
      shape(c, 'M136 85H394V127H126Z', '#08090ee3')
      label(c, 'BEST', 175, 113, 18, 68, gold)
      label(c, v.best, 375, 115, 26, 158, white, undefined, 0, 'right')
      rect(c, 389, 85, 5, 42, red)
      break
    case 'papaya':
      c.translate(50, 48)
      shape(c, 'M0 0H406L379 84H0Z', darkPanel(c, 84))
      shape(c, 'M0 0H116L91 84H0Z', papaya(c, 116))
      shape(c, 'M411 0H420L394 84H385Z', orange)
      label(c, v.lap, 52, 55, 54, 76, black, narrow, -10)
      label(c, 'LAP', 46, 75, 16, 65, black)
      label(c, v.elapsed, 245, 62, 60, 250, white, narrow, -8)
      shape(c, 'M0 88H265L252 128H0Z', '#0a0a0ce8')
      label(c, 'BEST', 47, 116, 19, 74, orange)
      label(c, v.best, 233, 117, 26, 150, white, undefined, -6, 'right')
      break
    case 'silver':
      c.translate(1483, 47)
      shape(c, 'M7 0H382Q389 0 389 7V76Q389 83 382 83H7Q0 83 0 76V7Q0 0 7 0Z', '#08161de6')
      rect(c, 0, 0, 6, 83, mint)
      label(c, 'LAP', 53, 30, 17, 70, mint)
      label(c, v.lap, 54, 68, 40, 82)
      rect(c, 102, 15, 1, 53, '#a6bcb981')
      label(c, v.elapsed, 244, 61, 54, 264, white, light)
      rect(c, 122, 86, 267, 42, '#061215cc')
      label(c, 'BEST', 171, 115, 17, 70, mint)
      label(c, v.best, 372, 117, 26, 156, white, undefined, 0, 'right')
      break
    case 'charge':
      c.translate(49, 48)
      shape(c, 'M0 0H407L376 80H0Z', midnight(c, 407))
      shape(c, 'M0 0H134L99 80H0Z', red)
      shape(c, 'M0 0H112L79 80H0Z', fade(c, 0, 0, 0, 80, '#ffea52', '#ffbb05'))
      label(c, 'LAP', 50, 25, 17, 66, navy)
      label(c, v.lap, 39, 70, 53, 65, navy, narrow, -10)
      label(c, v.elapsed, 249, 58, 49, 239, white, heavy, -10)
      shape(c, 'M0 84H293L274 129H0Z', navy)
      label(c, 'BEST', 53, 115, 19, 74, gold)
      label(c, v.best, 251, 116, 27, 152, white, undefined, -7, 'right')
      shape(c, 'M302 84H330L294 129H283Z', red)
      shape(c, 'M339 84H369L306 129Z', gold)
  }
  c.restore()
}

function loadGauge(c: C, f: HudFrame, x: number, y: number, color: string) {
  c.save()
  c.translate(x, y)
  disc(c, 0, 0, 46, '#05081136')
  arc(c, 46, 0, 360, '#e2ecffb0', 1.6)
  arc(c, 23, 0, 360, '#dfe5f56a', 1.4)
  line(c, 0, -51, 0, 51, '#cbdeef99', 1.4)
  line(c, -51, 0, 51, 0, '#cbdeef99', 1.4)
  ticks(c, 32, 46, 0, 360, 6, 2, '#ffffffa0', 8, 1)
  drawInertia(c, f, color)
  c.restore()
}

// 保证表针和数字使用相同的显示单位，刻度按整场最高车速选择。
export function speedScale(topKph: number, unit: HudFrame['unit']) {
  const top = topKph * (unit === 'mph' ? 0.621371 : 1)
  return Math.max(80, Math.ceil(top / 40) * 40)
}
function rossa(c: C, f: HudFrame, v: Dashboard) {
  const max = speedScale(v.top, f.unit)
  c.save()
  c.translate(175, 906)
  disc(c, 0, 0, 124, black)
  disc(c, 0, 0, 119, fade(c, 0, -119, 0, 238, '#292d33', '#07090b'))
  arc(c, 119, 0, 360, fade(c, 0, -119, 0, 238, white, '#66727e', '#f2f3f4'), 3)
  disc(c, 0, 0, 110, fade(c, 0, -110, 0, 220, '#ffea52', '#ffbb05'))
  arc(c, 101, -132, 132, black, 3)
  arc(c, 99, 66, 132, '#cc0712', 9)
  ticks(c, 40, 99, -132, 132, 16, 7, black, 5)
  for (let i = 0; i <= 8; i++) {
    const a = (-132 + i * 33) * rad
    label(c, String((i * max) / 8), 72 * Math.sin(a), 6 - 72 * Math.cos(a), 17, 32, black)
  }
  const speed = f.current?.speed
  if (speed != null && Number.isFinite(speed)) {
    const shown = Math.max(0, speed) * (f.unit === 'mph' ? 0.621371 : 1)
    c.save()
    c.rotate((-132 + 264 * Math.min(1, shown / max)) * rad)
    shape(c, 'M-4 0L-2 -96H2L4 0Z', '#da001c', '#6a0000', 1.4)
    c.restore()
  }
  disc(c, 0, 0, 52, black)
  disc(c, 0, 0, 48, '#16171a')
  label(c, v.speed, -1, 18, 65, 84, white, narrow, -7)
  label(c, v.unit, 0, 37, 13, 63, gold)
  tricolor(c, -25, 77, 50, 7)
  c.restore()
  c.translate(1550, 865)
  shape(c, 'M42 0H323V165H0Z', darkPanel(c, 165))
  shape(c, 'M38 0H162L120 165H-4Z', scarlet(c, 162))
  shape(c, 'M166 0H173L131 165H124Z', white)
  shape(c, 'M177 0H323V5H176Z', red)
  formulaWheel(c, 'rossa', 84, 66, v.angle, v.speed, v.fraction)
  loadGauge(c, f, 238, 66, gold)
}

function wings(c: C, f: HudFrame, v: Dashboard) {
  c.translate(960, 859)
  const lit = Math.round(15 * v.fraction)
  for (const side of [-1, 1]) {
    c.save()
    c.scale(side, 1)
    shape(c, 'M91 3L381 42L341 171L90 171Z', darkPanel(c, 171), '#ffffff38')
    shape(c, 'M111 4L382 40L375 57L119 23Z', '#443127')
    shape(c, 'M352 137L341 171H89L91 166H321Z', orange)
    c.translate(127, 6)
    for (let i = 0; i < 15; i++) {
      shape(c, 'M0 0L12 1.6L5 20L-7 18Z', i < lit ? orange : '#a08c7669')
      c.translate(16.7, 2.25)
    }
    c.restore()
  }
  c.save()
  c.translate(0, 88)
  c.scale(0.87, 0.87)
  formulaWheel(c, 'papaya', -246, 0, v.angle, v.speed, v.fraction)
  loadGauge(c, f, 246, 0, orange)
  c.restore()
  shape(c, 'M-126 0Q-130 -12 -117 -12H117Q130 -12 126 0L81 158Q79 165 71 165H-71Q-79 165 -81 158Z', black)
  shape(c, 'M-110 4H110L71 149H-71Z', fade(c, -110, 0, 220, 0, '#ffa20d', '#ff6800'))
  label(c, v.speed, -3, 110, 118, 144, black, narrow, -10)
  label(c, v.unit, 0, 138, 21, 102, black)
  for (let i = 0; i < 15; i++) rect(c, -104 + 14 * i, -5, 11, 6, i < lit ? orange : '#464549')
}
function silver(c: C, f: HudFrame, v: Dashboard) {
  rect(c, 0, 795, 1920, 285, fade(c, 0, 795, 0, 285, '#0000', '#020309b0'))
  c.save()
  c.translate(57, 927)
  c.shadowColor = '#000b'
  c.shadowBlur = 5
  const wide = v.speed.length > 2
  label(c, v.speed, 0, 10, 128, wide ? 212 : 144, white, light, 0, 'left')
  label(c, v.unit, wide ? 226 : 152, 10, 21, 95, mint, undefined, 0, 'left')
  rect(c, 0, 33, 370, 2, '#c2fffb47')
  rect(c, 0, 32, 370 * v.fraction, 4, mint)
  label(c, '6 s', 3, 78, 20, 46, '#d4e6e7', undefined, 0, 'left')
  speedCurve(
    c,
    f,
    recentSpeed(f),
    v.top,
    54,
    89,
    313,
    34,
    fade(c, 0, 55, 0, 44, mint + 'aa', mint + '00'),
    mint,
    mint,
  )
  c.restore()
  formulaWheel(c, 'silver', 1603, 936, v.angle, v.speed, v.fraction)
  line(c, 1702, 885, 1702, 1009, '#d2f1f970', 1)
  loadGauge(c, f, 1801, 936, mint)
}
function charge(c: C, f: HudFrame, v: Dashboard) {
  c.save()
  c.translate(1455, 868)
  shape(c, 'M3 162L66 26L418 0V162Z', midnight(c, 418), '#ffffff36')
  shape(c, 'M0 162L59 27L34 29L-17 162Z', red)
  shape(c, 'M-26 162L22 30L4 32L-37 162Z', gold)
  disc(c, 320, 83, 73, fade(c, 0, 10, 0, 146, '#ffea52', '#ffbb05'))
  shape(c, 'M44 114Q204 147 418 88V115Q247 165 25 155Z', red)
  shape(c, 'M34 132Q225 155 418 112V129Q264 164 22 159Z', '#ba062e')
  c.save()
  c.translate(79, 20)
  for (let i = 0; i < 16; i++) {
    shape(c, 'M0 0L12 -1L23 -25L11 -24Z', i < Math.round(16 * v.fraction) ? gold : '#12255fe6')
    c.translate(17, -1.3)
  }
  c.restore()
  label(c, v.speed, 151, 117, 108, 168, white, heavy, -11)
  label(c, v.unit, 318, 88, 26, 110, navy, heavy, -10)
  c.restore()
  c.translate(48, 866)
  shape(c, 'M0 0H373L310 164H0Z', midnight(c, 373))
  shape(c, 'M0 0H373L369 11H0Z', red)
  shape(c, 'M360 46L374 11H383L324 164H313Z', gold)
  formulaWheel(c, 'charge', 80, 72, v.angle, v.speed, v.fraction)
  c.save()
  c.translate(246, 71)
  arc(c, 57, -134, 134, red, 8)
  arc(c, 57, -50, 134, gold, 8)
  c.restore()
  loadGauge(c, f, 246, 71, gold)
  line(c, 171, 25, 149, 147, '#89a4e47a', 1.5)
}
function formula(
  id: Livery,
  name: string,
  accent: string,
  draw: (c: C, f: HudFrame, v: Dashboard) => void,
): Theme {
  const mapStyle = {
    accent,
    right: id === 'papaya' || id === 'charge',
    arrow: id === 'silver' ? black : accent,
    turnBadge(c: C, name: string) {
      const silver = id === 'silver'
      shape(c, 'M0 0H92L83 33H0Z', silver ? mint : id === 'charge' ? navy : '#0b0c12eb')
      if (id === 'rossa') tricolor(c, 0, 34, 82, 4)
      if (id === 'papaya' || id === 'charge') shape(c, 'M96 0H103L94 33H87Z', id === 'charge' ? red : orange)
      label(c, name, 28, 25, 23, 45, silver ? black : white, undefined, -9)
    },
  }
  return {
    id,
    name,
    preview: { accent, bg: black, border: accent, text: white },
    prepare: kerbTheme.prepare,
    drawHud(c, f) {
      design(c, f, () => {
        const { track, top } = stats(f.samples)
        const speed = f.current?.speed
        const fraction = speed != null && Number.isFinite(speed) ? Math.max(0, Math.min(1, speed / top)) : 0
        drawMap(c, f, track, mapStyle)
        const readings = values(f)
        timer(c, id, readings)
        draw(c, f, { ...readings, angle: steeringAngle(f), fraction, top })
      })
    },
  }
}
export const formulaThemes = [
  formula('rossa', '法拉利红', red, rossa),
  formula('papaya', '迈凯伦橙', orange, wings),
  formula('silver', '梅赛德斯银', mint, silver),
  formula('charge', '红牛蓝', gold, charge),
]

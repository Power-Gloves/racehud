import { localFrame, type Track } from './coordinates'
import { smoothSections } from './geometry'
import survey from './supermali.json'

// 郑州超级马力。断面从方格线向北，左右分别到沥青边缘，不含路肩。
// 原图量取后做场地尺度与透视拟合，表内位置、宽度均为估计值（米）。
export const supermali: Track = {
  id: 'supermali',
  name: '郑州超级马力卡丁车场',
  layout: 'main',
  version: '1',
  preferNearestEdge: true,
  direction: 'forward',
  source: 'aerial',
  frame: localFrame(survey.origin),
  sections: smoothSections(
    survey.sections.map(([x, y, left, right]) => ({ x, y, left, right })),
    2336,
  ),
}

// 沿程起止、侧别（左正右负）、含平涂的总宽。可追加变宽段起止、出口总宽、
// 板前平涂宽度、两端渐变长度。平涂不抬高车轮。
const count = supermali.sections.length
const length = supermali.sections.reduce((sum, a, i, road) => {
  const b = road[(i + 1) % count]
  return sum + Math.hypot(b.x - a.x, b.y - a.y)
}, 0)
const widths = [new Float32Array(count), new Float32Array(count)]
const paint = [new Float32Array(count), new Float32Array(count)]
for (const [
  start,
  end,
  side,
  width,
  from,
  to,
  exit,
  gap = 0,
  taper = 1.5,
] of survey.kerbs) {
  for (
    let i = Math.ceil((start * count) / length);
    i < (end * count) / length;
    i++
  ) {
    const s = (i * length) / count
    const mix =
      to > from ? Math.max(0, Math.min(1, (s - from) / (to - from))) : 0
    const board = width + ((exit ?? width) - width) * mix - gap
    const k = side > 0 ? 0 : 1
    paint[k][i] = gap
    widths[k][i] =
      gap + board * Math.min(1, (s - start) / taper, (end - s) / taper)
  }
}

export function maliKerb(i: number, side: number) {
  return widths[side > 0 ? 0 : 1][i % count]
}

maliKerb.inset = (i: number, side: number) => paint[side > 0 ? 0 : 1][i % count]

import type { HudFrame, Theme } from '../types'
import { stats } from '../stats'
import { design, text, line, rect, map, gforce, values, trace, white, mono, condensed, serif } from './graphics'
type C = CanvasRenderingContext2D
type Paint = (c: C, f: HudFrame, v: ReturnType<typeof values>) => void

function create(id: string, name: string, accent: string, paint: Paint): Theme {
  return { id, name, preview: { accent, bg: '#121921', border: accent, text: white },
    drawHud(c, f) { design(c, f, () => paint(c, f, values(f))) } }
}
function shape(c: C, d: string, color: string) {
  c.fillStyle = color
  c.fill(new Path2D(d))
}
function circle(c: C, x: number, y: number, r: number, color: string) {
  c.beginPath()
  c.arc(x,y,r,0,Math.PI*2)
  c.fillStyle = color
  c.fill()
}
function speed(c: C, v: string, x: number, y: number, size: number, width: number, color: string, font = condensed) {
  c.save()
  c.translate(x,y)
  c.transform(1,0,-.14,1,0,0)
  c.fillStyle = color
  c.textAlign = 'center'
  c.font = '600 ' + size + 'px ' + font
  c.fillText(v, 0, 0, width)
  c.restore()
}
function floor(c: C) {
  const fade = c.createLinearGradient(0,760,0,1080)
  fade.addColorStop(0,'#06091100')
  fade.addColorStop(1,'#060911d6')
  rect(c,0,760,1920,320,fade)
}
function progress(f: HudFrame) {
  const lap = f.currentLap
  return lap ? Math.max(0, Math.min(1, (f.playheadT - lap.startT) / (lap.lapTime * 1000))) : 0
}
function circuit(c: C, f: HudFrame, x: number, y: number, w: number, h: number, color: string) {
  const track = stats(f.samples).track
  const samples = track === f.samples ? f : { ...f, samples: track }
  c.save()
  c.translate(x + w/2, y + h/2)
  if (w > h && portrait(track)) {
    c.rotate(-Math.PI/2)
    map(c, samples, -h/2, -w/2, h, w, color)
  } else map(c, samples, -w/2, -h/2, w, h, color)
  c.restore()
}
const vertical = new WeakMap<HudFrame['samples'],boolean>()
function portrait(track: HudFrame['samples']) {
  if (!vertical.has(track) && track.length) {
    let north=-90, south=90, east=-180, west=180
    for (const s of track) {
      north=Math.max(north,s.lat); south=Math.min(south,s.lat)
      east=Math.max(east,s.lng); west=Math.min(west,s.lng)
    }
    vertical.set(track, north-south > (east-west)*Math.cos(track[0].lat*Math.PI/180))
  }
  return vertical.get(track)
}
const cobalt = create('apex','冰川蓝','#438fff',(c,f,v) => {
  const blue = '#1558ef', ink = '#091932'
  floor(c)
  shape(c,'M72 62H533L506 153H72Z',white)
  shape(c,'M72 62H205L178 153H72Z',blue)
  text(c,'LAP',128,94,22,white,mono,'center')
  speed(c,v.lap,121,140,52,92,white)
  speed(c,v.elapsed,344,129,64,282,ink)
  shape(c,'M72 153H506L491 204H72Z','#061939ed')
  text(c,'BEST',94,188,22,'#97deff',mono)
  text(c,v.best,189,190,31,white,mono)
  for(let i=0;i<3;i++) line(c,437+i*13,191,445+i*13,166,'#6ccaff',5)
  shape(c,'M60 997L105 851H117L72 997Z',white)
  shape(c,'M72 997L117 851H358L313 997Z',blue)
  speed(c,v.speed,201,973,150,198,white,'Arial')
  shape(c,'M326 987L348 913H485L462 987Z',white)
  text(c,v.unit,405,960,25,ink,mono,'center')
  const limit = Math.max(100,Math.ceil(stats(f.samples).top/20)*20)
  for(let i=0;i<24;i++) shape(c,'M'+(355+i*13)+' 907l9 -29h10l-9 29Z',i < (f.current?.speed ?? 0)*24/limit ? i>=20 ? '#63d4ff' : white : '#ffffff44')
  shape(c,'M485 987L506 913H733L711 987Z','#061631dc')
  text(c,'Δ',518,964,29,'#84dcff',mono)
  text(c,v.delta,699,965,32,v.deltaColor,mono,'right')
  circuit(c,f,1532,825,305,142,white)
  line(c,1532,994,1837,994,'#ffffff55',3)
  line(c,1532,994,1532+305*progress(f),994,'#4399ff',5)
})

const radial = create('chrono','夜航仪表','#ff9d42',(c,f,v) => {
  const amber='#ff993e', paper='#ffefd7', cx=1658, cy=816
  const limit=Math.max(100,Math.ceil(stats(f.samples).top*(f.unit === 'mph' ? .621371 : 1)/50)*50)
  const angle=(n:number)=>(142+n*2.56)*Math.PI/180
  const point=(n:number,r:number):[number,number]=>[cx+r*Math.cos(angle(n)),cy+r*Math.sin(angle(n))]
  circle(c,cx,cy,194,'#080b0fec')
  function arc(n:number,color:string,w:number) {
    c.beginPath(); c.arc(cx,cy,171,angle(0),angle(n)); c.lineWidth=w; c.strokeStyle=color; c.stroke()
  }
  arc(100,'#ffffff30',10)
  const pos=Number(v.speed)*100/limit
  if(Number.isFinite(pos)) arc(pos,amber,10)
  for(let i=0;i<=50;i++) {
    line(c,...point(i*2,159),...point(i*2,i%5 ? 151:138),paper,i%5 ? 2:4)
    if(i%10===0) {
      const [x,y]=point(i*2,116)
      text(c,String(limit*i/50),x,y+8,23,paper,mono,'center')
    }
  }
  if(Number.isFinite(pos)) shape(c,'M'+point(pos,186)+'L'+point(pos-1.9,137)+'L'+point(pos,115)+'L'+point(pos+1.9,137)+'Z','#ff5940')
  text(c,v.speed,cx,cy+34,110,white,condensed,'center')
  text(c,v.unit,cx,cy+71,22,amber,mono,'center')
  line(c,cx-78,cy+96,cx+78,cy+96,'#ffffff50')
  text(c,'Δ '+v.delta,cx,cy+139,30,amber,mono,'center')
  c.beginPath(); c.roundRect(74,781,450,218,20); c.fillStyle='#0d1015e6'; c.fill()
  text(c,'LAP '+v.lap,104,829,26,amber,mono)
  circuit(c,f,315,794,180,46,amber)
  line(c,104,853,495,853,'#ffffff44')
  text(c,v.elapsed,102,929,75)
  text(c,'BEST',104,974,22,amber,mono)
  text(c,v.best,486,975,30,paper,mono,'right')
  for(let i=0;i<3;i++) rect(c,434+i*19,881,11,40,i<Math.ceil(progress(f)*3)?amber:'#ff993e44')
})

const air = create('air','白线','#95ffdf',(c,f,v) => {
  const mint='#95ffdf'
  floor(c)
  c.shadowColor='#050b11'; c.shadowBlur=6
  text(c,v.speed,80,984,154)
  text(c,v.unit,310,978,24,mint,mono)
  text(c,'Δ '+v.delta,610,979,34,mint,mono,'right')
  line(c,84,1010,610,1010,'#ffffff77',2)
  line(c,84,1010,84+526*(f.current?.speed ?? 0)/stats(f.samples).top,1010,mint,5)
  for(let i=0;i<=20;i++) line(c,84+i*26.3,1010,84+i*26.3,1010-(i%5?6:14),white,2)
  circuit(c,f,821,857,278,109,mint)
  const ratio=progress(f)
  for(let i=0;i<=60;i++) line(c,694+i*8.9,1006,694+i*8.9,1006-(i%10?7:18),i/60<ratio?mint:'#ffffff80',2)
  shape(c,'M'+(694+534*ratio)+' 998l-7 -14h14Z',mint)
  text(c,'LAP '+v.lap,1340,918,24,mint,mono)
  text(c,v.elapsed,1837,948,78,white,condensed,'right')
  line(c,1340,968,1835,968,'#ffffff88',2)
  text(c,'BEST',1340,1009,22,mint,mono)
  text(c,v.best,1838,1010,34,white,mono,'right')
})

const pit = create('endurance','计时墙','#e2ff44',(c,f,v) => {
  const acid='#e2ff44'
  shape(c,'M66 365H352L389 402V1002H66Z','#0a0e10e8')
  shape(c,'M66 365H352L389 402V428H66Z',acid)
  text(c,'LAP  '+v.lap,93,411,34,'#121510',mono)
  for(let i=0;i<4;i++) shape(c,'M'+(270+i*17)+' 411l12 -29h10l-12 29Z','#121510')
  speed(c,v.speed,182,568,150,185,white)
  text(c,v.unit,362,566,21,acid,mono,'right')
  for(let i=0;i<3;i++) line(c,96,603+i*48,358,603+i*48,'#ffffff33')
  trace(c,f,96,598,262,102,acid)
  text(c,'−8s',95,725,18,'#aec0c1',mono)
  text(c,'NOW',359,725,18,'#aec0c1',mono,'right')
  line(c,92,743,360,743,'#ffffff44')
  text(c,v.elapsed,91,806,57)
  text(c,'BEST',95,852,20,'#aec0c1',mono)
  text(c,v.best,361,852,27,white,mono,'right')
  line(c,92,875,360,875,'#ffffff44')
  gforce(c,f,148,940,45,acid)
  text(c,'Δ  '+v.delta,361,931,24,v.deltaColor,mono,'right')
  text(c,Math.hypot(f.current?.gLat ?? 0,f.current?.gLong ?? 0).toFixed(2)+' G',361,970,23,white,mono,'right')
  circuit(c,f,1548,76,290,131,acid)
})

const club = create('heritage','俱乐部','#ebd6aa',(c,f,v) => {
  const green='#053d33',cream='#f9edcf',red='#c63320'
  c.beginPath(); c.roundRect(418,856,1084,144,72); c.fillStyle=green; c.fill()
  c.beginPath(); c.roundRect(427,865,1066,126,63); c.fillStyle=cream; c.fill()
  rect(c,565,868,410,120,green)
  circle(c,491,928,57,red)
  text(c,'LAP',491,906,19,cream,mono,'center')
  speed(c,v.lap,486,963,62,86,cream)
  text(c,'LAP TIME',604,907,20,'#d9bc7b',mono)
  text(c,v.elapsed,601,969,54,cream,serif)
  text(c,'BEST',1014,907,20,green,mono)
  text(c,v.best,1011,969,49,green,serif)
  line(c,1278,887,1278,969,'#15353166',2)
  speed(c,v.speed,1371,944,80,142,red,serif)
  text(c,v.unit,1378,974,19,green,mono,'center')
  shape(c,'M926 868h15l-32 120h-15Z','#d9bc7b')
  shape(c,'M949 868h15l-32 120h-15Z',red)
  circuit(c,f,78,83,300,135,cream)
})
export const collection = [cobalt,radial,air,pit,club]

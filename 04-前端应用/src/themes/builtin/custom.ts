import { trackProjection, stats, cornerAt } from '../stats'
import { lapClock } from '../../telemetry/session'
/**
 * 主题：自定义（基于赛车游戏HUD设计）
 *
 * 字体：Orbitron（赛车/航天感数字字体）+ Rajdhani（窄体科技标签）
 * 风格：
 *   - 左下：圆形速度表，黄绿渐变弧线，显示最高/最低速度
 *   - 右上：深色半透明面板，显示多圈圈速和进度条
 *   - 右下：白色赛道轮廓 + 青色位置点
 *   - G球：透明叠加
 */
import type { Theme, HudFrame } from '../types'
import {
  pctBox, type WidgetSkin, drawCard, type Box,
} from '../widgets'

/** 绘制圆角矩形 */
function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + rr, y)
  ctx.lineTo(x + w - rr, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr)
  ctx.lineTo(x + w, y + h - rr)
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h)
  ctx.lineTo(x + rr, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr)
  ctx.lineTo(x, y + rr)
  ctx.quadraticCurveTo(x, y, x + rr, y)
  ctx.closePath()
}

// 数字用 Aldrich（等宽科技字体，每位数字宽度一致，不跳动）
// 标签用 Rajdhani（窄体科技感）
const NUM_FONT = '"Aldrich", "Open Sans", sans-serif'
const LABEL_FONT = '600 12px "Rajdhani", "Open Sans", sans-serif'

/** 透明 skin：用于速度表和G球 */
const TRANSPARENT_SKIN: WidgetSkin = {
  glow: { color: '#000000', opacity: 0.25 },
  padding: 8,
  textColor: '#ffffff',
  textDimColor: '#e0e0e0',
  accentColor: '#00e5ff', // 青色
  goodColor: '#4ade80', // 绿色（速度表弧线）
  warnColor: '#fb923c', // 橙色（速度表弧线起始）
  numFont: NUM_FONT,
  labelFont: LABEL_FONT,
  textShadow: 'rgba(0,0,0,0.95)',
}

/** 深色卡片 skin：用于右上角圈速面板 */
const DARK_CARD_SKIN: WidgetSkin = {
  bg: 'rgba(0,0,0,0.50)', // 纯黑色,50%透明度(更不透明)
  border: 'rgba(255,255,255,0.05)',
  borderWidth: 1,
  radius: 28, // 更大的圆角,从20改为28
  padding: 20,
  textColor: '#ffffff',
  textDimColor: '#94a3b8',
  accentColor: '#00e5ff', // 青色
  goodColor: '#4ade80', // 绿色
  warnColor: '#fb923c', // 橙色
  numFont: NUM_FONT,
  labelFont: LABEL_FONT,
  textShadow: 'rgba(0,0,0,0.85)',
}

/** 赛道地图 skin：白色线条 + 青色位置点 */
const MAP_SKIN: WidgetSkin = {
  // 去掉glow阴影
  padding: 8,
  textColor: '#ffffff',
  textDimColor: '#e0e0e0',
  accentColor: '#00e5ff', // 青色位置点
  goodColor: '#ffffff', // 白色赛道线
  warnColor: '#fb923c',
  numFont: NUM_FONT,
  labelFont: LABEL_FONT,
  textShadow: 'rgba(0,0,0,0.95)',
}

/** 自定义赛道地图绘制（无背景、无TRACK字样） */
function drawCustomMiniMap(
  ctx: CanvasRenderingContext2D,
  box: Box,
  frame: HudFrame,
  skin: WidgetSkin,
) {
  // 不绘制背景卡片
  const pad = skin.padding ?? 8

  const trackSamples = stats(frame.samples).track
  if (trackSamples.length < 2) return

  const { proj, path } = trackProjection(trackSamples, box.x + pad, box.y + pad, box.w - pad * 2, box.h - pad * 2)
  ctx.save()
  ctx.strokeStyle = skin.goodColor || '#ffffff'
  ctx.lineWidth = 6  // 从4改为6
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'  // 添加圆角端点
  if (skin.textShadow) { ctx.shadowColor = skin.textShadow; ctx.shadowBlur = 6 }
  ctx.stroke(path)
  ctx.restore()

  // 绘制终点线（方格旗样式 - 棋盘格）
  if (frame.finishLine) {
    const [ax, ay] = proj(frame.finishLine.a.lat, frame.finishLine.a.lng)
    const [bx, by] = proj(frame.finishLine.b.lat, frame.finishLine.b.lng)
    
    // 计算线段长度和垂直方向
    const dx = bx - ax
    const dy = by - ay
    const len = Math.sqrt(dx * dx + dy * dy)
    const nx = -dy / len  // 垂直方向X
    const ny = dx / len   // 垂直方向Y
    
    ctx.save()
    
    // 方格旗参数
    const checkSize = 6      // 每个方格的边长
    const flagWidth = 12     // 旗帜宽度(垂直于线段方向)
    const numChecksAlong = Math.min(120, Math.ceil(len / checkSize))
    const numChecksAcross = Math.ceil(flagWidth / checkSize)
    
    // 绘制棋盘格
    for (let row = 0; row < numChecksAcross; row++) {
      for (let col = 0; col < numChecksAlong; col++) {
        // 棋盘格黑白交替
        const isBlack = (row + col) % 2 === 0
        ctx.fillStyle = isBlack ? '#000000' : '#ffffff'
        
        // 计算方格的四个顶点
        const t0 = (col * checkSize) / len
        const t1 = Math.min(((col + 1) * checkSize) / len, 1)
        const w0 = (row - numChecksAcross / 2) * checkSize
        const w1 = (row + 1 - numChecksAcross / 2) * checkSize
        
        const x0 = ax + dx * t0 + nx * w0
        const y0 = ay + dy * t0 + ny * w0
        const x1 = ax + dx * t1 + nx * w0
        const y1 = ay + dy * t1 + ny * w0
        const x2 = ax + dx * t1 + nx * w1
        const y2 = ay + dy * t1 + ny * w1
        const x3 = ax + dx * t0 + nx * w1
        const y3 = ay + dy * t0 + ny * w1
        
        // 填充方格
        ctx.beginPath()
        ctx.moveTo(x0, y0)
        ctx.lineTo(x1, y1)
        ctx.lineTo(x2, y2)
        ctx.lineTo(x3, y3)
        ctx.closePath()
        ctx.fill()
      }
    }
    
    ctx.restore()
  }

  // 当前位置点（青色）- 最后绘制，确保在最上层
  if (frame.current) {
    const [cx, cy] = proj(frame.current.lat, frame.current.lng)
    ctx.save()
    ctx.fillStyle = skin.accentColor || '#00e5ff'
    if (skin.textShadow) { ctx.shadowColor = skin.accentColor; ctx.shadowBlur = 8 }
    ctx.beginPath()
    ctx.arc(cx, cy, 5, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
  
  // 不绘制 TRACK 标签
}

const SCROLL_DURATION = 500

function drawCustomLapList(
  ctx: CanvasRenderingContext2D,
  box: Box,
  frame: HudFrame,
  skin: WidgetSkin,
) {
  // 调整位置：从右上角齐平位置，向下62.5px，向左62.5px
  // 原始box是基于pctBox计算的，需要重新定位到绝对右上角
  // 右边缘对齐：frame.width - box.w（让右边贴齐），然后左移62.5px
  // 顶部对齐：0，然后下移62.5px
  const alignedX = frame.width - box.w - 62.5  // 右边缘齐平后左移62.5px
  const alignedY = 62.5  // 顶部齐平后下移62.5px
  box = { ...box, x: alignedX, y: alignedY }
  
  drawCard(ctx, box, skin)
  const pad = skin.padding ?? 20
  
  // 获取有效圈数据
  const valid = frame.laps.filter(l => l.lapNum > 0 && l.lapTime > 0)
  if (valid.length === 0) return
  
  const { bestLap, currentLap } = frame
  const currentLapNum = currentLap?.lapNum ?? 0
  const scrollAnimStartTime = currentLapNum > 1 ? currentLap!.startT : -Infinity
  let scrollOffset = 0
  const elapsed = frame.playheadT - scrollAnimStartTime
  if (elapsed >= 0 && elapsed < SCROLL_DURATION) {
    // 使用缓动函数: easeOutCubic
    const progress = elapsed / SCROLL_DURATION
    const eased = 1 - Math.pow(1 - progress, 3)
    const availH = box.h - pad * 2 - 28 - 20 // 总高度
    const lineH = availH / 5
    scrollOffset = lineH * (1 - eased) // 从1个行高滚动到0
  }
  
  // ===== 顶部：LAP | 秒差胶囊 | TIME =====
  const headerY = box.y + pad
  const capsuleHeight = 22  // 从22改为18,更扁
  const capsuleWidth = box.w - pad * 2 - 120  // 从160改为120,胶囊更宽
  const capsuleX = box.x + pad + 60  // 从80改为60
  const capsuleY = headerY
  
  // 数据列的X坐标
  const lapColX = box.x + pad + 12  // 从20改为12,更靠近边缘
  const timeColX = box.x + box.w - pad - 12  // 从20改为12,更靠近边缘
  
  // 绘制 "LAP" 标签(青色,更大)
  ctx.save()
  ctx.font = '700 18px "Arial", sans-serif'
  ctx.fillStyle = '#00ffff'  // 青色
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  if (skin.textShadow) { ctx.shadowColor = skin.textShadow; ctx.shadowBlur = 3 }
  ctx.fillText('LAP', lapColX, capsuleY + capsuleHeight / 2)
  ctx.restore()
  
  // 绘制 "TIME" 标签(青色,更大)
  ctx.save()
  ctx.font = '700 18px "Arial", sans-serif'
  ctx.fillStyle = '#00ffff'  // 青色
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  if (skin.textShadow) { ctx.shadowColor = skin.textShadow; ctx.shadowBlur = 3 }
  ctx.fillText('TIME', timeColX, capsuleY + capsuleHeight / 2)
  ctx.restore()
  
  // 绘制秒差胶囊(水平仪样式 - 横向)
  if (currentLap && frame.current && frame.current.bestCompare != null) {
    // 使用会话计算的 GPS 秒差或设备读数
    const bestCompare = frame.current.bestCompare ?? 0
    const deltaText = (bestCompare >= 0 ? '+' : '') + bestCompare.toFixed(2) + 's'
    
    const centerX = capsuleX + capsuleWidth / 2
    
    // 背景轨道(深灰色半透明)
    ctx.save()
    ctx.fillStyle = 'rgba(60,60,60,0.6)'
    roundRect(ctx, capsuleX + 2, capsuleY + 2, capsuleWidth - 4, capsuleHeight - 4, (capsuleHeight - 4) / 2)
    ctx.fill()
    ctx.restore()
    
    // 中线刻度(白色细线)
    ctx.save()
    ctx.strokeStyle = 'rgba(255,255,255,0.5)'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(centerX, capsuleY + 3)
    ctx.lineTo(centerX, capsuleY + capsuleHeight - 3)
    ctx.stroke()
    ctx.restore()
    
    // 秒差进度条(横向,直线)
    // 注意: 如果bestCompare接近0(±0.05秒内),不显示进度条
    if (Number.isFinite(bestCompare) && Math.abs(bestCompare) > 0.05) {
      // 满格为 1 秒
      const FULL_SCALE = 1.0
      const ratio = Math.max(-1, Math.min(1, bestCompare / FULL_SCALE))
      const fillW = ((capsuleWidth - 4) / 2) * Math.abs(ratio)
      
      ctx.save()
      if (bestCompare < 0) {
        // 快(负数)：从中间往右延伸，绿色 #33cc33
        ctx.fillStyle = '#33cc33'
        ctx.fillRect(centerX, capsuleY + 2, fillW, capsuleHeight - 4)
      } else {
        // 慢(正数)：从中间往左延伸，红色
        ctx.fillStyle = '#ff4444'
        ctx.fillRect(centerX - fillW, capsuleY + 2, fillW, capsuleHeight - 4)
      }
      ctx.restore()
    }
    
    // 胶囊外框(白色,更细) - 画在最上层,遮盖进度条边缘
    ctx.save()
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'
    ctx.lineWidth = 2
    roundRect(ctx, capsuleX, capsuleY, capsuleWidth, capsuleHeight, capsuleHeight / 2)
    ctx.stroke()
    ctx.restore()
    
    // 秒差文字(白色粗体,带阴影)
    ctx.save()
    ctx.font = '700 13px "Arial", sans-serif'  // 字号从15改为13
    ctx.fillStyle = '#ffffff'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.shadowColor = 'rgba(0,0,0,0.9)'
    ctx.shadowBlur = 4
    ctx.fillText(deltaText, centerX, capsuleY + capsuleHeight / 2)
    ctx.restore()
  }
  
  // ===== 圈速列表 =====
  const listStartY = headerY + capsuleHeight + 20
  const maxLaps = 5
  
  // 只显示当前圈及之前的圈(使用之前定义的currentLapNum)
  const relevantLaps = valid.filter(l => l.lapNum <= currentLapNum)
  
  // 已完成的圈(不包括当前圈)
  const completedLaps = relevantLaps.filter(l => !l.isCurrent && l.lapTime > 0)
  
  // 当前圈(如果存在)
  const currentLapData = relevantLaps.find(l => l.isCurrent)
  
  // 组合显示列表: 最近4圈已完成的 + 当前圈(如果有)
  let displayLaps = completedLaps.slice(Math.max(0, completedLaps.length - 4))
  if (currentLapData) {
    displayLaps = [...displayLaps, currentLapData]
  }
  
  const availH = box.h - pad * 2 - capsuleHeight - 20
  const lineH = availH / maxLaps
  const fontSize = Math.min(42, lineH * 0.75)
  
  displayLaps.forEach((lap, idx) => {
    const y = listStartY + idx * lineH + scrollOffset // 加上滚动偏移
    
    // 如果Y坐标超出可见区域,跳过绘制
    if (y < listStartY - lineH || y > box.y + box.h) return
    
    const isBest = bestLap && lap.lapNum === bestLap.lapNum
    const isCurrent = lap.isCurrent
    
    // 圈号颜色
    const lapColor = isBest ? '#a78bfa' : isCurrent ? '#4ade80' : 'rgba(255,255,255,0.6)'
    
    // 绘制圈号(粗体)
    ctx.save()
    ctx.font = `700 ${fontSize}px "Arial", sans-serif`
    ctx.fillStyle = lapColor
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    if (skin.textShadow) { ctx.shadowColor = skin.textShadow; ctx.shadowBlur = 4 }
    ctx.fillText(String(lap.lapNum).padStart(2, '0'), lapColX, y)
    ctx.restore()
    
    // 绘制时间(已完成显示固定时间,当前圈显示实时计时)
    let timeStr
    if (isCurrent && frame.current) {
      // 当前圈: 显示实时用时 lapTimeInLap (毫秒)
      const currentLapTimeMs = frame.current.lapTimeInLap ?? 0
      timeStr = formatLapTime(currentLapTimeMs / 1000)
    } else {
      // 已完成的圈: 显示固定圈速
      timeStr = formatLapTime(lap.lapTime)
    }
    
    const timeColor = isBest ? '#a78bfa' : isCurrent ? '#4ade80' : 'rgba(255,255,255,0.95)'
    ctx.save()
    ctx.font = `700 ${fontSize}px "Arial", sans-serif`
    ctx.fillStyle = timeColor
    ctx.textAlign = 'right'
    ctx.textBaseline = 'top'
    if (skin.textShadow) { ctx.shadowColor = skin.textShadow; ctx.shadowBlur = 4 }
    ctx.fillText(timeStr, timeColX, y)
    ctx.restore()
  })
}

/** 格式化圈速时间 */
function formatLapTime(seconds: number): string {
  return lapClock(seconds, 3).replace(':', "'").replace('.', '"')
}

/** 自定义速度表 + G力球组合（从8点钟到2点钟的弧线） */
function drawCustomSpeedGauge(
  ctx: CanvasRenderingContext2D,
  box: Box,
  frame: HudFrame,
  skin: WidgetSkin,
  showCornerLabels = true,  // 是否显示弯道速度标签
) {
  const speed = frame.current?.speed ?? 0
  const gLong = frame.current?.gLong ?? 0  // 纵向G力
  const gLat = frame.current?.gLat ?? 0    // 横向G力
  const currentTime = frame.playheadT
  const maxSpd = stats(frame.samples).top
  const ratio = Math.max(0, Math.min(1, speed / maxSpd))

  // 不绘制背景卡片，保持透明
  // drawCard(ctx, box, skin)

  // G球和速度表中心坐标 - 下移45px（90-45）
  const cx = box.x + box.w / 2
  const cy = box.y + box.h / 2 + 45
  const r = Math.min(box.w, box.h) * 0.35
  
  // 弧线角度：从8点钟位置到2点钟位置
  // 直接测试：8点钟应该在左下，2点钟应该在右上
  const startAng = (140 * Math.PI) / 180  // 先试210度
  const endAng = (320 * Math.PI) / 180    // 210 + 210 = 420度（相当于60度）
  const totalAng = endAng - startAng
  const fillAng = startAng + totalAng * ratio

  ctx.save()
  ctx.lineCap = 'round'
  
  // 背景轨道 - 从8点钟到2点钟（黑色半透明，和右侧列表一致）
  ctx.beginPath()
  ctx.arc(cx, cy, r, startAng, endAng)
  ctx.strokeStyle = 'rgba(0,0,0,0.50)'  // 改为黑色50%透明度
  ctx.lineWidth = Math.max(4, r * 0.10)
  ctx.stroke()
  
  // 填充弧（使用线性渐变：绿色→黄色→橙红色）
  // 创建从起点到终点的渐变
  const startX = cx + Math.cos(startAng) * r
  const startY = cy + Math.sin(startAng) * r
  const endX = cx + Math.cos(endAng) * r
  const endY = cy + Math.sin(endAng) * r
  
  const gradient = ctx.createLinearGradient(startX, startY, endX, endY)
  gradient.addColorStop(0, '#4ade80')    // 绿色
  gradient.addColorStop(0.5, '#fbbf24')  // 黄色
  gradient.addColorStop(1, '#ef4444')    // 红色
  
  ctx.beginPath()
  ctx.arc(cx, cy, r, startAng, fillAng)
  ctx.strokeStyle = gradient
  ctx.stroke()
  ctx.restore()

  // 中心G力球背景 - 三层同心圆（都用黑色，透明度每圈递减10%）
  const gBallR = r * 0.82  // 继续增大,更贴近速度弧线
  const ringGap = gBallR * 0.25  // 每圈之间的间距调大
  
  // 最外层（黑色，50%透明度）
  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, gBallR, 0, 2 * Math.PI)
  ctx.fillStyle = 'rgba(0,0,0,0.50)'
  ctx.fill()
  ctx.restore()
  
  // 中间层（黑色，40%透明度）
  const midR = gBallR - ringGap
  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, midR, 0, 2 * Math.PI)
  ctx.fillStyle = 'rgba(0,0,0,0.40)'
  ctx.fill()
  ctx.restore()
  
  // 最内层（黑色，30%透明度）
  const innerR = midR - ringGap
  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, innerR, 0, 2 * Math.PI)
  ctx.fillStyle = 'rgba(0,0,0,0.30)'
  ctx.fill()
  ctx.restore()

  // G力球十字线
  ctx.save()
  ctx.strokeStyle = 'rgba(255,255,255,0.3)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(cx - gBallR, cy)
  ctx.lineTo(cx + gBallR, cy)
  ctx.moveTo(cx, cy - gBallR)
  ctx.lineTo(cx, cy + gBallR)
  ctx.stroke()
  ctx.restore()

  // 更新极值并记录痕迹 - 已禁用渐隐效果
  const MAX_G = 3
  const gLatNorm = -gLat / MAX_G  // 横向G力（反向）
  const gLongNorm = -gLong / MAX_G // 纵向G力（反向）
  
  // G力点（青色双层圆圈）- 在痕迹之上绘制
  const dotX = cx + gLatNorm * gBallR * 0.8
  const dotY = cy + gLongNorm * gBallR * 0.8
  
  // 外圈（深色）
  ctx.save()
  ctx.beginPath()
  ctx.arc(dotX, dotY, 10, 0, 2 * Math.PI)
  ctx.fillStyle = 'rgba(0, 229, 255, 0.25)'  // 更透明的青色
  if (skin.textShadow) { ctx.shadowColor = '#00e5ff'; ctx.shadowBlur = 12 }
  ctx.fill()
  ctx.restore()
  
  // 内圈（亮色）
  ctx.save()
  ctx.beginPath()
  ctx.arc(dotX, dotY, 5, 0, 2 * Math.PI)
  ctx.fillStyle = '#00e5ff'  // 纯青色
  if (skin.textShadow) { ctx.shadowColor = '#00e5ff'; ctx.shadowBlur = 8 }
  ctx.fill()
  ctx.restore()

  // G力总值显示在G球中心（按设计图要求）- 暂时隐藏
  // const gTotal = Math.sqrt(gLong * gLong + gLat * gLat)  // 未使用
  // ctx.save()
  // const gFontSize = Math.round(r * 0.35)
  // ctx.font = `700 ${gFontSize}px ${skin.numFont}`
  // ctx.fillStyle = '#ffffff'
  // ctx.textAlign = 'center'
  // ctx.textBaseline = 'middle'
  // if (skin.textShadow) { ctx.shadowColor = skin.textShadow; ctx.shadowBlur = 4 }
  // ctx.fillText(`${gTotal.toFixed(1)}G`, cx, cy)
  // ctx.restore()

  // R-值标签（G力球底部居中位置，浅灰色背景，白色文字）
  ctx.save()
  const rLabelSize = Math.round(r * 0.13)  // 从0.16改为0.13，更小
  
  // 缩小盒子尺寸，更精致
  const rBgW = rLabelSize * 4.5
  const rBgH = rLabelSize + 4     // 从6改为4，更紧凑
  
  // 位置：G球底部居中
  const rBgX = cx - rBgW / 2
  const rBgY = cy + gBallR - rBgH - 10
  
  // 绘制半透明背景（浅灰色，更精致）
  ctx.fillStyle = 'rgba(200,200,200,0.25)'
  roundRect(ctx, rBgX, rBgY, rBgW, rBgH, 3)  // 从4改为3，圆角更小
  ctx.fill()
  
  // 可选：添加边框让盒子更精致
  ctx.strokeStyle = 'rgba(255,255,255,0.15)'
  ctx.lineWidth = 0.5
  roundRect(ctx, rBgX, rBgY, rBgW, rBgH, 3)
  ctx.stroke()
  
  // 使用Arial字体，白色
  ctx.font = `700 ${rLabelSize}px "Arial", sans-serif`
  ctx.fillStyle = '#ffffff'
  ctx.textBaseline = 'middle'
  if (skin.textShadow) { ctx.shadowColor = skin.textShadow; ctx.shadowBlur = 3 }
  
  // 构建文本
  const gValue = Math.abs(gLat).toFixed(1)
  const rText = `R-${gValue}G`
  
  // 居中绘制（文字内容下移1.5px）
  ctx.textAlign = 'center'
  ctx.fillText(rText, cx, rBgY + rBgH / 2 + 1.5)
  ctx.restore()

  // 速度数字（左上角外侧，固定位置，右对齐避免跳动）
  const speedX = cx - r * 1.8  // 从2.1改为1.8，往右移
  const speedY = cy - r * 0.8
  ctx.save()
  const numFontSize = Math.round(box.h * 0.11)  // 调整为0.11
  ctx.font = `700 ${numFontSize}px ${skin.numFont}`
  ctx.fillStyle = skin.textColor
  ctx.textAlign = 'right'  // 改为右对齐
  ctx.textBaseline = 'middle'
  if (skin.textShadow) { ctx.shadowColor = skin.textShadow; ctx.shadowBlur = 6 }
  // 给数字预留固定宽度（3位数的空间）
  const numberX = speedX + numFontSize * 2  // 固定位置
  ctx.fillText(String(Math.round(speed * (frame.unit === 'mph' ? .621371 : 1))), numberX, speedY)
  ctx.restore()

  // 单位（数字右侧固定位置）
  ctx.save()
  const unitSize = Math.round(numFontSize * 0.35)
  ctx.font = `700 ${unitSize}px "Rajdhani", sans-serif`
  ctx.fillStyle = skin.textDimColor
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'  // 与数字同一基线
  if (skin.textShadow) { ctx.shadowColor = skin.textShadow; ctx.shadowBlur = 4 }
  const unitText = frame.unit === 'mph' ? 'MPH' : 'KM/H'
  ctx.fillText(unitText, numberX + 8, speedY)  // 固定距离
  ctx.restore()

  // 0刻度（8点钟位置，左下角）
  const zeroAng = startAng
  const zeroX = cx + Math.cos(zeroAng) * (r + 18)
  const zeroY = cy + Math.sin(zeroAng) * (r + 18)
  ctx.save()
  const scaleSize = Math.round(r * 0.24)  // 从0.32改为0.24
  ctx.font = `700 ${scaleSize}px "Rajdhani", sans-serif`
  ctx.fillStyle = skin.textDimColor
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  if (skin.textShadow) { ctx.shadowColor = skin.textShadow; ctx.shadowBlur = 4 }
  ctx.fillText('0', zeroX, zeroY)
  ctx.restore()

  // 最大刻度（2点钟位置，右上角）
  const maxAng = endAng
  const maxX = cx + Math.cos(maxAng) * (r + 28)  // 改为28
  const maxY = cy + Math.sin(maxAng) * (r + 28)
  ctx.save()
  ctx.font = `700 ${scaleSize}px "Rajdhani", sans-serif`
  ctx.fillStyle = skin.textDimColor
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  if (skin.textShadow) { ctx.shadowColor = skin.textShadow; ctx.shadowBlur = 4 }
  ctx.fillText(String(Math.round(maxSpd * (frame.unit === 'mph' ? .621371 : 1))), maxX, maxY)
  ctx.restore()
  
  // 绘制弯道速度标签（右侧）
  if (showCornerLabels) {
    drawCornerSpeedLabels(ctx, cx, cy, r, frame, currentTime)
  }
}

export const customTheme: Theme = {
  id: 'custom',
  name: 'DSK专属',
  preview: {
    bg: '#1e293b', // 深蓝灰色
    border: 'rgba(255,255,255,0.13)',
    text: '#ffffff',
    accent: '#00e5ff', // 青色
  },
  drawHud(ctx, frame) {
    // 右下角：自定义赛道地图（无背景、无TRACK字样）
    drawCustomMiniMap(ctx, pctBox(frame, 'br', 0.02, 0.04, 0.18, 0.28), frame, MAP_SKIN)
    
    // 右上角：自定义圈速信息面板（缩小宽度到16%）
    drawCustomLapList(ctx, pctBox(frame, 'tr', 0.02, 0.02, 0.16, 0.20), frame, DARK_CARD_SKIN)
    
    // 左下角：自定义速度表
    drawCustomSpeedGauge(ctx, pctBox(frame, 'bl', 0.02, 0.04, 0.18, 0.28), frame, TRANSPARENT_SKIN)
  },
}

// 无圈速版主题
export const customNoLapTheme: Theme = {
  id: 'custom-no-lap',
  name: 'DSK专属（无圈速版）',
  preview: {
    bg: '#1e293b',
    border: 'rgba(255,255,255,0.13)',
    text: '#ffffff',
    accent: '#00e5ff',
  },
  drawHud(ctx, frame) {
    // 右下角：自定义赛道地图
    drawCustomMiniMap(ctx, pctBox(frame, 'br', 0.02, 0.04, 0.18, 0.28), frame, MAP_SKIN)
    
    // 不绘制右上角圈速列表
    
    // 左下角：自定义速度表（不显示弯道速度标签）
    drawCustomSpeedGauge(ctx, pctBox(frame, 'bl', 0.02, 0.04, 0.18, 0.28), frame, TRANSPARENT_SKIN, false)
  },
}

/** 绘制弯道速度标签 */
function drawCornerSpeedLabels(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  frame: HudFrame,
  currentTime: number
) {
  const displayData = cornerAt(frame.samples, currentTime)
  if (!displayData || currentTime - displayData.timestamp >= 3000) return
  const opacity = Math.min(1, (3000 - currentTime + displayData.timestamp) / 1000)
  // 标签位置：速度表右侧（往右移避免遮挡G球）
  const labelX = cx + r * 1.5  // 从1.2改为1.5，往右移
  const labelW = r * 2.2
  const labelH = r * 0.35
  // const labelGap = r * 0.15  // 未使用
  
  const maxLabelY = cy - r * 0.4
  const minLabelY = cy + r * 0.2
  
  ctx.save()
  ctx.globalAlpha = opacity
  
  // 上方：绿色 Max Speed 标签
  ctx.fillStyle = 'rgba(76, 175, 80, 0.9)'  // 绿色
  roundRect(ctx, labelX, maxLabelY, labelW, labelH, 6)
  ctx.fill()
  
  // Max Speed 文字
  const maxFontSize = Math.round(labelH * 0.45)
  ctx.font = `700 ${maxFontSize}px "Arial", sans-serif`
  ctx.fillStyle = '#ffffff'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText('Max Speed', labelX + labelH * 0.3, maxLabelY + labelH * 0.5)
  
  // 速度数字（右侧）
  const speedFontSize = Math.round(labelH * 0.55)
  ctx.font = `700 ${speedFontSize}px "Arial", sans-serif`
  ctx.textAlign = 'right'
  const unit = frame.unit === 'mph' ? 'mph' : 'km/h'
  ctx.fillText(`${Math.round(displayData.maxSpeed * (frame.unit === 'mph' ? .621371 : 1))}${unit}`, labelX + labelW - labelH * 0.3, maxLabelY + labelH * 0.5)
  
  // 下方：红色/橙色 Min Speed 标签
  ctx.fillStyle = 'rgba(255, 87, 34, 0.9)'  // 橙红色
  roundRect(ctx, labelX, minLabelY, labelW, labelH, 6)
  ctx.fill()
  
  // Min Speed 文字
  ctx.font = `700 ${maxFontSize}px "Arial", sans-serif`
  ctx.fillStyle = '#ffffff'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText('Min Speed', labelX + labelH * 0.3, minLabelY + labelH * 0.5)
  
  // 速度数字（右侧）
  ctx.font = `700 ${speedFontSize}px "Arial", sans-serif`
  ctx.textAlign = 'right'
  ctx.fillText(`${Math.round(displayData.minSpeed * (frame.unit === 'mph' ? .621371 : 1))}${unit}`, labelX + labelW - labelH * 0.3, minLabelY + labelH * 0.5)
  
  ctx.restore()
}

/** 序列时间轴统一换算；所有偏移为毫秒，视频位置为秒。 */
export function videoToGps(videoSec: number, dataStart: number, dataOffset: number, videoOffset: number) {
  return dataStart + videoSec * 1000 + videoOffset - dataOffset
}

export function gpsToVideo(gpsT: number, dataStart: number, dataOffset: number, videoOffset: number) {
  return (gpsT - dataStart + dataOffset - videoOffset) / 1000
}

/** 关键帧相对素材起点，目标在序列时间轴上。吸附范围固定为 9 个屏幕像素。 */
export function snapOffset(offset: number, mark: number, target: number | null, pxPerMs: number) {
  if (target == null || Math.abs(offset + mark - target) * pxPerMs > 9) return offset
  return target - mark
}

/** 仅用于点选圈卡。浏览器回读 currentTime 时可能截掉小数微秒，导致落回上一圈。 */
export function lapSeekTime(startT: number, dataStart: number, dataOffset: number, hasVideo: boolean) {
  return startT - dataStart + dataOffset + (hasVideo ? 1 : 0)
}

export function validateRange(startSec: number, endSec: number, duration: number) {
  if (![startSec, endSec, duration].every(Number.isFinite) || duration <= 0) throw new Error('导出时间无效')
  const start = Math.max(0, startSec), end = Math.min(duration, endSec)
  if (start >= end) throw new Error('导出范围与视频没有有效重叠，请检查对齐或起止时间')
  return { startSec: start, endSec: end }
}

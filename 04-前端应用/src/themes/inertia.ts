// 屏幕坐标向右、向下为正。小球显示惯性，保留遥测值和曲线原有的加速度符号。
export function inertia(gLat: number, gLong: number) {
  return { x: -gLat, y: gLong }
}

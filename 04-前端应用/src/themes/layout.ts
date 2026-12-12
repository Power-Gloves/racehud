/** 画布与 HUD 设计尺寸独立，只有视频随用户选择旋转。 */
export const HUD_W = 1920
export const HUD_H = 1080

export function videoLayout(width: number, height: number, rotation: number, sourceWidth: number, sourceHeight: number) {
  const sideways = rotation % 180 !== 0
  const boxWidth = sideways ? height : width
  const boxHeight = sideways ? width : height
  const scale = Math.min(boxWidth / sourceWidth, boxHeight / sourceHeight)
  return {
    boxWidth, boxHeight,
    drawW: Math.max(1, Math.round(sourceWidth * scale)),
    drawH: Math.max(1, Math.round(sourceHeight * scale)),
  }
}

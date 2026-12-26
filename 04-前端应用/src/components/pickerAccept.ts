/**
 * 手机系统可能把包含 video/* 的混合列表交给图库，或将未知的 GPS
 * 扩展名置灰。移动端不传 accept，选完后再按入口校验文件。
 */
export function pickerAccept(
  types: string,
  device: Pick<Navigator, 'userAgent' | 'maxTouchPoints'> = navigator,
) {
  return isMobileDevice(device) ? undefined : types
}

export function isMobileDevice(device: Pick<Navigator, 'userAgent' | 'maxTouchPoints'> = navigator) {
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(device.userAgent)
  const desktopIPad = /Macintosh/i.test(device.userAgent) && device.maxTouchPoints > 1
  return mobile || desktopIPad
}

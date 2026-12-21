/** 交给浏览器下载，延迟释放 URL，让移动浏览器有时间读取文件。 */
export function downloadFile(blob: Blob, filename: string, release?: () => void) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  try {
    link.click()
  } finally {
    link.remove()
    setTimeout(() => {
      URL.revokeObjectURL(url)
      release?.()
    }, 60_000)
  }
}

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { downloadFile } from '../export/download'
import { isMobileDevice } from './pickerAccept'
import './video-save.css'

type Release = (blob: Blob) => Promise<void>

function prepareVideo(blob: Blob, filename: string, release: Release) {
  // File 只引用已有 Blob，保留磁盘流式输出。清理仍须使用原始 OPFS File。
  const file = new File([blob], filename, { type: 'video/mp4' })
  let shareable = false
  try {
    shareable = !!navigator.share && !!navigator.canShare?.({ files: [file] })
  } catch { /* 部分内置浏览器无法检查文件分享能力，仍可下载 */ }
  const url = URL.createObjectURL(file)
  let requested = false
  let timer: number | undefined
  function clear() {
    window.clearTimeout(timer)
    window.removeEventListener('pagehide', clear)
    URL.revokeObjectURL(url)
    void release(blob)
  }
  return {
    file, url, shareable,
    requested() { requested = true },
    clear,
    dispose() {
      // 下载没有完成回调。等待用户关闭面板后才开始计时，允许重试及浏览器接管文件。
      if (!requested) return clear()
      window.addEventListener('pagehide', clear, { once: true })
      timer = window.setTimeout(clear, 60_000)
    },
  }
}

export function useVideoSave() {
  const [video, setVideo] = useState<ReturnType<typeof prepareVideo> | null>(null)
  useEffect(() => {
    if (!video) return
    const leave = (event: PageTransitionEvent) => {
      if (!event.persisted) video.clear()
    }
    window.addEventListener('pagehide', leave)
    return () => {
      window.removeEventListener('pagehide', leave)
      video.dispose()
    }
  }, [video])

  function saveVideo(blob: Blob, filename: string, release: Release) {
    if (!isMobileDevice()) {
      downloadFile(blob, filename, () => void release(blob))
      return '已请求下载 MP4，请查看浏览器下载记录'
    }
    try {
      setVideo(prepareVideo(blob, filename, release))
      return null
    } catch (error) {
      void release(blob)
      throw error
    }
  }
  const saveDialog = video && createPortal(
    <SaveDialog video={video} close={() => setVideo(null)} />, document.body,
  )
  return { saveVideo, saveDialog }
}

function SaveDialog({ video, close }: { video: ReturnType<typeof prepareVideo>; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [sharing, setSharing] = useState(false)
  const [message, setMessage] = useState('')
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])

  async function share() {
    setSharing(true)
    video.requested()
    try {
      await navigator.share({ files: [video.file] })
      setMessage('已交给系统分享，请在目标应用查看。')
    } catch (err) {
      setMessage(err instanceof DOMException && err.name === 'AbortError'
        ? '已取消分享，仍可下载或重新分享。'
        : '分享失败，请点「下载 MP4」或打开视频后保存。')
    } finally {
      setSharing(false)
    }
  }
  return <dialog className="video-save" aria-label="视频已生成" ref={ref}
    onKeyDown={e => e.stopPropagation()}
    onCancel={e => { e.preventDefault(); close() }}>
    <header><h2>视频已生成</h2><button type="button" onClick={close}>关闭</button></header>
    <p>{video.file.name} · {(video.file.size / 1048576).toFixed(1)} MB</p>
    <div className="video-save-actions">
      <a href={video.url} download={video.file.name} target="_blank" rel="noopener noreferrer" onClick={() => {
        video.requested()
        setMessage('请查看浏览器下载记录。没有下载时，可以重试。')
      }}>下载 MP4</a>
      {video.shareable && <button type="button" onClick={share} disabled={sharing}>系统分享</button>}
    </div>
    <p role="status">{message || '确认保存后再关闭，关闭后将清理临时文件。'}</p>
    <p>下载失败？{video.shareable ? '试试系统分享，或' : '可尝试'}<a href={video.url} target="_blank" rel="noopener noreferrer"
      onClick={() => video.requested()}>打开视频</a>后用播放器保存。</p>
  </dialog>
}

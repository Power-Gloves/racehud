import { StreamTarget } from 'mediabunny'

/** 输出到浏览器私有磁盘，不在 JS 堆内累积完整视频。 */
export async function createDiskOutput(destination?: FileSystemFileHandle) {
  if (!destination && !navigator.storage?.getDirectory) throw new Error('当前浏览器不支持磁盘流式导出，请使用新版 Chrome 或 Edge')
  const root = destination ? null : await navigator.storage.getDirectory()
  const name = `racehud-export-${crypto.randomUUID()}.mp4`
  const handle = destination ?? await root!.getFileHandle(name, { create: true })
  let writable: FileSystemWritableFileStream
  try { writable = await handle.createWritable() }
  catch (error) { if (!destination) await root!.removeEntry(name).catch(() => {}); throw error }
  let closed = false
  let length = 0
  const target = new StreamTarget(new WritableStream({
    // 小块顺序写，等上一次写完再创建下一个浏览器文件通道。
    async write(chunk) {
      try {
        // 部分移动端写入器会写出整个底层缓冲区。回填 mdat 头时只传有效字节，
        // 避免把同一 512 KiB 块的其他内容覆盖到首帧上。
        const { data } = chunk
        await writable.write(data.byteLength === data.buffer.byteLength
          ? chunk : { ...chunk, data: data.slice() })
        length = Math.max(length, chunk.position + chunk.data.byteLength)
      } catch (error) {
        if (error instanceof Error && /data.?pipe|out of memory/i.test(error.message))
          throw new Error('浏览器无法创建文件写入通道，请释放系统内存、关闭其他导出任务，使用普通窗口重试')
        throw error
      }
    },
    // 成功才提交目标文件；取消时保留原文件内容。
    async close() {},
    async abort() { if (!closed) { await writable.abort(); closed = true } },
  }), { chunked: true, chunkSize: 512 * 1024 })
  async function remove() {
    if (!closed) { await writable.abort().catch(() => {}); closed = true }
    if (!destination) await root!.removeEntry(name).catch(() => {})
  }
  return { target, remove, async finish(gps?: Uint8Array<ArrayBuffer>, signal?: AbortSignal) {
    // finalize may patch an earlier MP4 header. Append at EOF, not the last seek.
    if (gps) for(let i=0;i<gps.length;i+=524288) {
      signal?.throwIfAborted()
      await writable.write({type:'write',position:length+i,data:gps.slice(i,i+524288)})
    }
    signal?.throwIfAborted()
    await writable.close(); closed = true
    const file = await handle.getFile()
    if (!destination) cleanups.set(file, remove)
    return file
  } }
}

const cleanups = new WeakMap<Blob, () => Promise<void>>()
/** 下载已交给浏览器后释放临时文件；直接调用导出引擎的调用者也可显式释放。 */
export async function releaseExport(blob: Blob) {
  const cleanup = cleanups.get(blob)
  if (cleanup) { cleanups.delete(blob); await cleanup() }
}

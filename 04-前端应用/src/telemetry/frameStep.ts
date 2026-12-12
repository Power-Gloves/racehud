// 仅在首次逐帧操作时读取时间戳，避免载入长片时遍历全部包。
const times = new WeakMap<File, Promise<number[]>>()
async function readTimes(file: File) {
  const { Input, BlobSource, ALL_FORMATS, EncodedPacketSink } = await import('mediabunny')
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS })
  try {
    const track = await input.getPrimaryVideoTrack()
    if (!track) throw new Error('没有视频轨道')
    const result: number[] = []
    for await (const packet of new EncodedPacketSink(track).packets(undefined, undefined, { metadataOnly: true })) {
      result.push(packet.timestamp)
    }
    return result.sort((a,b) => a-b)
  } finally { input.dispose() }
}

export async function nextFrame(file: File, t: number, direction: number) {
  if (!times.has(file)) times.set(file, readTimes(file))
  const pts = await times.get(file)!
  let lo = 0, hi = pts.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (pts[mid] <= t + .00001) lo = mid + 1
    else hi = mid
  }
  return pts[Math.max(0, Math.min(pts.length - 1, lo - 1 + direction))] ?? t
}

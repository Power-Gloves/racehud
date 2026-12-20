import assert from 'node:assert/strict'
import { webcrypto } from 'node:crypto'
import { Output, Mp4OutputFormat, EncodedAudioPacketSource, EncodedPacket } from 'mediabunny'
import { createDiskOutput } from '../src/export/storage'

// 实际 MP4 复用器连接模拟磁盘：验证写入早于 finalize，取消不提交目标文件。
async function run() {
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} })
  if (!globalThis.crypto) Object.defineProperty(globalThis, 'crypto', { value: webcrypto })
  for (const scenario of ['success', 'cancel', 'failure']) {
    let bytes = 0, closed = false, aborted = false
    let eof = 0
    // 模拟忽略视图范围、总是写入整个 ArrayBuffer 的文件接口。
    const diskBytes = new Uint8Array(10 * 1024 * 1024)
    const writes: number[] = []
    const handle = {
      createWritable: async () => ({
        write: async (chunk: { position: number; data: Uint8Array }) => {
          if (scenario === 'failure') throw new Error('模拟磁盘写入失败')
          diskBytes.set(new Uint8Array(chunk.data.buffer), chunk.position)
          bytes += chunk.data.byteLength
          writes.push(chunk.position)
          eof = Math.max(eof, chunk.position + chunk.data.byteLength)
        },
        close: async () => { closed = true },
        abort: async () => { aborted = true },
      }),
      getFile: async () => new Blob(),
    } as unknown as FileSystemFileHandle
    const disk = await createDiskOutput(handle)
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: false }), target: disk.target })
    const source = new EncodedAudioPacketSource('opus')
    output.addAudioTrack(source)
    let failed = false
    try {
      await output.start()
      // 合成包仅测试复用/存储背压，不测试解码；实拍解码另由浏览器验证。
      for (let i = 0; i < 2048; i++) {
        await source.add(new EncodedPacket(new Uint8Array(4096).fill(0x57), 'key', i * .02, .02),
          i === 0 ? { decoderConfig: { codec: 'opus', sampleRate: 48000, numberOfChannels: 2 } } : undefined)
      }
      assert.ok(bytes > 4 * 1024 * 1024, '编码过程中应已分批写出，不能等结束才积累输出')
      assert.equal(closed, false, '未成功 finalize 之前不能提交文件')
      if (scenario === 'cancel') { await output.cancel(); await disk.remove(); assert.equal(closed, false); assert.equal(aborted, true) }
      else {
        await output.finalize()
        const mp4End = eof
        const gps = new Uint8Array(512 * 1024 + 17)
        gps.fill(0x88, 512 * 1024)
        await disk.finish(gps)
        const view = new DataView(diskBytes.buffer)
        const mdat = view.getUint32(0)
        assert.equal(view.getUint32(mdat + 4), 0x6d646174, 'mdat 必须紧接 ftyp')
        assert.equal(view.getUint32(mdat + view.getUint32(mdat) + 4), 0x6d6f6f76)
        assert.ok(diskBytes.slice(mdat + 16, mdat + 16 + 4096).every(v => v === 0x57))
        assert.deepEqual(diskBytes.slice(mp4End, eof), gps)
        assert.deepEqual(writes.slice(-2), [mp4End, mp4End + 512 * 1024])
        assert.equal(eof, mp4End + gps.length)
        assert.equal(closed, true)
      }
    } catch (error) {
      failed = true
      await output.cancel().catch(() => {})
      await disk.remove()
      if (scenario !== 'failure') throw error
      assert.match((error as Error).message, /模拟磁盘/)
      assert.equal(closed, false)
      assert.equal(aborted, true)
    }
    assert.equal(failed, scenario === 'failure')
    console.log('通过：磁盘输出 ' + scenario)
  }
}
run().catch(error => { console.error(error); process.exitCode = 1 })

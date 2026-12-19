import assert from 'node:assert/strict'
import { webcrypto } from 'node:crypto'
import JSZip from 'jszip'
import { parseDlap } from '../src/telemetry/dlap'
import { deriveLaps } from '../src/telemetry/laps'

if (!globalThis.crypto) Object.defineProperty(globalThis, 'crypto', { value: webcrypto })

// 生成最小测试包，不在仓库中保存车友的日志。
async function parse(files: Record<string, string>, declared?: string) {
  const inner = new JSZip()
  inner.file('data.json', JSON.stringify({ createTime: 1797669123.6, dataInfoFile: declared }))
  for (const [name, text] of Object.entries(files)) inner.file(name, text)
  const bytes = (s: string) => new TextEncoder().encode(s.padEnd(16, '\0'))
  const key = await crypto.subtle.importKey('raw', bytes('i2FleZnd'), 'AES-CBC', false, ['encrypt'])
  const group = await crypto.subtle.encrypt({ name: 'AES-CBC', iv: bytes('i3ev8len') }, key,
    await inner.generateAsync({ type: 'uint8array' }))
  return parseDlap(await new JSZip().file('session.group', group).generateAsync({ type: 'uint8array' }))
}

async function run() {
  const rows = [0, 1, 2].map(i => [
    i === 2 ? 0 : i / 10, 549141.7 + i / 10, 45, 0, 50, 35, 114, 0, 1, 20, 90,
    0, 0, 0, 0, i === 2 ? 2 : 1, '', 0, 0, 0, 0, 0, 0, 0, 0, 1797669123.7 + i / 10, 0,
  ])
  const text = rows.map(row => row.join(',')).join('\n')
  const name = 'loopdata_test.TXT'
  const d = await parse({ 'notes.txt': 'ignore', 'loopdata_extra.txt': 'ignore', [name]: text }, name)
  assert.deepEqual(d.samples.map(s => s.t), [1797669123700, 1797669123800, 1797669123900])
  assert.equal(d.meta.relativeTime, false)
  assert.equal(d.meta.sampleRate, 10)
  assert.equal(deriveLaps(d.samples).bestLap?.lapTime, 0.2)
  console.log('通过：loopdata 使用元数据指定的日志，按绝对时间分圈')
  const legacy = rows.map((row, i) => [row[0], 30723.7 + i / 10, ...row.slice(2, 16)].join(',')).join('\n')
  for (const ext of ['cir', 'csv']) {
    const old = await parse({ [name]: 'invalid', ['data.' + ext]: legacy }, name)
    assert.deepEqual(old.samples, d.samples)
  }
  console.log('通过：混合包优先保留 CIR 和 CSV 原始解析')
  await assert.rejects(parse({ 'notes.txt': text }), /主数据/)
  await assert.rejects(parse({ [name]: text, 'loopdata_other.txt': text }), /主数据/)
  await assert.rejects(parse({ [name]: legacy }), /时间戳/)
  await assert.rejects(parse({ [name]: text.split('\n').reverse().join('\n') }), /倒退/)
  console.log('通过：拒绝未知、歧义、时间戳缺失或倒退的 TXT 日志')
}
run().catch(error => { console.error(error); process.exitCode = 1 })

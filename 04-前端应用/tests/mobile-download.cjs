// Run with Vite on localhost:5174 and Playwright installed (NODE_PATH is supported).
// ffmpeg -f lavfi -i testsrc2=size=480x270:rate=24 -t 2 -c:v libx264 demo.mp4
// node tests/mobile-download.cjs demo.mp4
const { chromium, devices } = require('playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const base = process.env.RH_URL || 'http://127.0.0.1:5174/'

async function run() {
  const video = fs.readFileSync(process.argv[2])
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const page = await browser.newPage({ ...devices['Pixel 7'], acceptDownloads: true })
    await page.goto(base)
    const gps = await page.evaluate(async () => {
      const { packGps } = await import('/src/telemetry/racehudGps.ts')
      const samples = Array.from({ length: 21 }, (_, i) => ({
        t: i * 100, lat: 31 + i * .00001, lng: 121, speed: 40, heading: 0, altitude: 1,
        acceleration: 0, gLat: 0, gLong: 0, distance: i, lapNum: 1, lapTimeInLap: i * 100, sats: 10,
      }))
      return [...packGps({ samples, meta: { sampleRate: 10, relativeTime: true } }, 0, 2000)]
    })
    await page.evaluate(() => {
      delete window.showSaveFilePicker
      window.blocked = 0
      window.shares = 0
      document.addEventListener('click', e => {
        if (e.target.download && (!e.isTrusted || !navigator.userActivation.isActive)) {
          e.preventDefault()
          window.blocked++
        }
      }, true)
      navigator.canShare = ({ files }) => files[0].type === 'video/mp4'
      navigator.share = async ({ files }) => {
        window.shared = [navigator.userActivation.isActive, files[0].name, files[0].size]
        window.shares++
        if (window.shares < 3) throw new DOMException('test', window.shares === 1 ? 'AbortError' : 'NotAllowedError')
        if (window.shares === 4) return new Promise(() => {})
      }
      const timeout = window.setTimeout
      window.setTimeout = (fn, ms, ...args) => timeout(fn, ms === 60000 ? 250 : ms, ...args)
    })
    await page.locator('input[aria-label="视频和 GPS 日志"]').setInputFiles({
      name: 'demo.mp4', mimeType: 'video/mp4', buffer: Buffer.concat([video, Buffer.from(gps)]),
    })
    await page.getByRole('button', { name: '导出带 HUD 的视频' }).tap()
    await page.waitForFunction(() => window.blocked || document.querySelector('dialog[open]'))
    assert.equal(await page.evaluate(() => window.blocked), 0, 'encoding must not trigger an untrusted download')
    const dialog = page.getByRole('dialog', { name: '视频已生成' })
    const link = dialog.getByRole('link', { name: '下载 MP4' })
    const share = dialog.getByRole('button', { name: '系统分享' })
    await share.tap()
    await dialog.getByText(/已取消分享/).waitFor()
    await share.tap()
    await dialog.getByText(/分享失败/).waitFor()
    await share.tap()
    await dialog.getByText(/已交给系统分享/).waitFor()
    // Some mobile browsers never resolve the native share request.
    await share.tap()
    assert.equal(await share.isDisabled(), true)
    assert.equal(await dialog.getByRole('button', { name: '关闭' }).isEnabled(), true)
    const filename = await link.getAttribute('download')
    const rootFiles = () => page.evaluate(async () => {
      const files = []
      for await (const name of (await navigator.storage.getDirectory()).keys()) files.push(name)
      return files
    })
    assert.equal((await rootFiles()).length, 1)
    for (let i = 0; i < 2; i++) {
      await page.waitForTimeout(450)
      const [download] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }), link.tap()])
      assert.equal(download.suggestedFilename(), filename)
      const bytes = fs.readFileSync(await download.path())
      assert.equal(bytes.toString('ascii', 4, 8), 'ftyp')
      assert.deepEqual(await page.evaluate(() => window.shared), [true, filename, bytes.length])
      assert.equal(await page.evaluate(async data => {
        const { readGps } = await import('/src/telemetry/racehudGps.ts')
        const binary = Uint8Array.from(atob(data), c => c.charCodeAt(0))
        return (await readGps(new File([binary], 'saved.mp4'))).samples.length
      }, bytes.toString('base64')), 21)
    }
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'detached' })
    await page.waitForTimeout(700)
    assert.deepEqual(await rootFiles(), [])
    console.log('通过：移动端保存、取消分享、分享失败、分享未返回、重复下载、内嵌 GPS 与临时文件释放')
  } finally {
    await browser.close()
  }
}
run().catch(e => { console.error(e); process.exitCode = 1 })

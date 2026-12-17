import { createServer } from 'vite'
import {
  existsSync,
  readFileSync,
  createReadStream,
  statSync,
  readdirSync,
} from 'node:fs'
import { join } from 'node:path'
const root = process.argv[2]
const log = readdirSync(root).find((f) => f.endsWith('20_40_01.dlap'))
const files = {
  '/__mailang/video': join(root, 'racehud_1790666903470.mp4'),
  '/__mailang/log': join(root, log),
}
// 仅在本机开发服务器开放指定的展厅文件，不复制到 public 或构建产物。
const lab =
  process.argv[3] ||
  'D:/MY_workSpeace/Docker_tools/视频制作/项目/2026-12-17_卡丁车三维展厅'
const library = join(lab, 'site/data/list.js')
const models = new Map()
if (existsSync(library)) {
  const list = JSON.parse(
    readFileSync(library, 'utf8')
      .trim()
      .replace(/^window.library=/, '')
      .replace(/;$/, ''),
  )[0]
  list.unshift({
    key: 'mod',
    name: 'Modular Kart · KA100',
    angle: 0,
    by: 'ohyeah2389',
    license: 'CC BY-NC-ND 4.0',
    url: 'https://github.com/ohyeah2389/Modular-Kart',
  })
  for (const item of list) {
    if (
      !/^[a-zA-Z0-9]+$/.test(item.key) ||
      ['Frame', '353711'].includes(item.key)
    )
      continue
    const source = join(lab, 'site/data', item.key + '.js')
    if (existsSync(source))
      models.set('/__mailang/' + item.key + '.glb', { source, item })
  }
  for (const file of [
    'paint.mjs',
    'ricciardo/map.mjs',
    'ricciardo/images.mjs',
  ]) {
    files['/__mailang/' + file] = join(lab, 'src', file)
  }
}
const server = await createServer({
  server: { host: '127.0.0.1', port: 5186, strictPort: true, cors: false },
  plugins: [
    {
      name: 'local-mailang',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const model = models.get(req.url)
          const catalog = req.url === '/__mailang/catalog'
          if (!model && !catalog && !Object.hasOwn(files, req.url))
            return next()
          if (
            req.headers.host !== '127.0.0.1:5186' ||
            req.headers['sec-fetch-site'] !== 'same-origin'
          ) {
            res.writeHead(403).end()
            return
          }
          if (catalog) {
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify([...models.values()].map((m) => m.item)))
            return
          }
          if (model) {
            const raw = readFileSync(model.source, 'utf8')
            const encoded = raw.split('"')[3]
            res.setHeader('Content-Type', 'model/gltf-binary')
            res.end(Buffer.from(encoded, 'base64'))
            return
          }
          const file = files[req.url],
            size = statSync(file).size
          const range = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/)
          const start = Number(range?.[1] || 0),
            end = Math.min(size - 1, Number(range?.[2] || size - 1))
          if (start > end) {
            res.writeHead(416).end()
            return
          }
          res.setHeader(
            'Content-Type',
            file.endsWith('.mjs')
              ? 'text/javascript'
              : file.endsWith('mp4')
                ? 'video/mp4'
                : 'application/octet-stream',
          )
          res.setHeader('Content-Length', end - start + 1)
          res.setHeader('Accept-Ranges', 'bytes')
          if (range)
            res.setHeader(
              'Content-Range',
              'bytes ' + start + '-' + end + '/' + size,
            )
          res.writeHead(range ? 206 : 200)
          const stream = createReadStream(file, { start, end })
          res.on('close', () => stream.destroy())
          stream.on('error', () => res.destroy()).pipe(res)
        })
      },
    },
  ],
})
await server.listen()
server.printUrls()

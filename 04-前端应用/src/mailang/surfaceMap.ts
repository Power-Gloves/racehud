import * as T from 'three'

// 每次导出只生成两张同尺寸贴图。噪声首尾相接，沿用场地原来的配色、UV 和采样设置。
export function surfaceMap(source: T.CanvasTexture, road: boolean) {
  const original = source.image as HTMLCanvasElement
  const { width, height } = original
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return source
  ctx.drawImage(original, 0, 0)
  const pixels = ctx.getImageData(0, 0, width, height)
  const data = pixels.data
  let seed = road ? 221 : 197
  const noise = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296 - 0.5
  }
  // 沥青沿行车方向拉长磨损纹理，草地用不同尺度的斑块打散重复条纹。
  function layer(nx: number, ny: number) {
    const grid = Float32Array.from({ length: nx * ny }, noise)
    return (x: number, y: number) => {
      const u = x * nx / width, v = y * ny / height
      const i = Math.floor(u), j = Math.floor(v)
      const r = (i + 1) % nx, a = j * nx, b = ((j + 1) % ny) * nx
      const top = grid[a + i] * (1 - u + i) + grid[a + r] * (u - i)
      const bottom = grid[b + i] * (1 - u + i) + grid[b + r] * (u - i)
      return top + (bottom - top) * (v - j)
    }
  }
  const broad = layer(5, 5)
  const patches = layer(22, road ? 8 : 22)
  const detail = layer(128, road ? 19 : 96)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      const field = broad(x, y) * 0.5 + patches(x, y) * 0.3 + detail(x, y) * 0.2
      if (road) {
        const wear = field * 28 + noise() * 13
        const gray = data[i + 1] * 0.83 + wear
        data[i] = gray - 8
        data[i + 1] = gray
        data[i + 2] = gray + 9
      } else {
        const light = 0.82 + field * 0.92 + noise() * 0.12
        const dry = Math.max(0, field) * 32
        data[i] = data[i] * light + dry
        data[i + 1] = data[i + 1] * light
        data[i + 2] = data[i + 2] * light + 4
      }
    }
  }
  ctx.putImageData(pixels, 0, 0)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = source.colorSpace
  map.wrapS = source.wrapS
  map.wrapT = source.wrapT
  map.repeat.copy(source.repeat)
  map.rotation = source.rotation
  map.anisotropy = source.anisotropy
  return map
}

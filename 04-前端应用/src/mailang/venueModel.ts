import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'

export function release(root: T.Object3D) {
  root.traverse(o => {
    if (o instanceof T.Mesh) {
      o.geometry.dispose()
      o.material.dispose()
    }
  })
}

// 赛道库和复盘共用一套材质，GLB 只在实际进入场地后下载。
export async function loadVenue(id: string, signal: AbortSignal) {
  const res = await fetch(import.meta.env.BASE_URL + 'mycarting/' + id + '.glb', { signal })
  if (!res.ok) throw Error('Model unavailable')
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const model = (await loader.parseAsync(await res.arrayBuffer(), '')).scene
  // UV 第一行供地面等纯色物体使用，末行沿路肩每两米重复一次。
  const pixels = new Uint8Array(64 * 64 * 4).fill(255)
  for (let y = 32; y < 64; y++)
    for (let x = 0; x < 32; x++)
      pixels.set([201, 10, 9, 255], (y * 64 + x) * 4)
  const stripes = new T.DataTexture(pixels, 64, 64)
  stripes.wrapS = T.RepeatWrapping
  stripes.generateMipmaps = true
  stripes.minFilter = T.LinearMipmapLinearFilter
  stripes.magFilter = T.LinearFilter
  stripes.needsUpdate = true
  model.traverse(o => {
    if (o instanceof T.Mesh) {
      o.material.dispose()
      o.material = new T.MeshLambertMaterial({ map: stripes, vertexColors: true, flatShading: true, side: T.DoubleSide })
    }
  })
  model.updateMatrixWorld(true)
  return { model, stripes }
}

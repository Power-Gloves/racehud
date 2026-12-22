import { surfaceMap } from './surfaceMap'
import * as T from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { Wheels } from './motion'

export function lighting(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  height: (x: number, z: number) => number,
) {
  const pmrem = new T.PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  const env = pmrem.fromScene(room, 0.045)
  room.dispose()
  pmrem.dispose()
  scene.environment = env.texture
  scene.environmentIntensity = 0.65
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  const sun = new T.DirectionalLight(0xfff4de, 2.15)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, {
    left: -2,
    right: 2,
    top: 2,
    bottom: -2,
    near: 0.2,
    far: 14,
  })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.mapSize.set(512, 512)
  sun.shadow.bias = -0.0003
  sun.shadow.normalBias = 0.003
  const rim = new T.DirectionalLight(0xc7ddff, 1.45)
  rim.position.set(2, 1, -3)
  scene.add(
    sun,
    sun.target,
    rim,
    new T.HemisphereLight(0xeef4ff, 0x757886, 1.1),
  )
  // 仅在车身周围接收投影，避免整条赛道共用低分辨率阴影。
  const floor = new T.PlaneGeometry(3.8, 3.8, 32, 32)
  floor.rotateX(-Math.PI / 2)
  const shadow = new T.Mesh(
    floor,
    new T.ShadowMaterial({ opacity: 0.56, depthWrite: false }),
  )
  shadow.receiveShadow = true
  shadow.renderOrder = 2
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (const [t, a] of [
    [0, 1],
    [0.4, 0.77],
    [0.7, 0.3],
    [1, 0],
  ])
    g.addColorStop(t, 'rgba(0,0,0,' + a + ')')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  const tex = new T.CanvasTexture(canvas)
  const discs = Array.from({ length: 5 }, (_, i) => {
    const mesh = new T.Mesh(
      new T.PlaneGeometry(1, 1),
      new T.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: i ? 0.93 : 0.82,
        depthWrite: false,
      }),
    )
    mesh.rotation.x = -Math.PI / 2
    mesh.scale.set(i ? 0.46 : 1.98, i ? 0.42 : 2.75, 1)
    mesh.renderOrder = 3
    return mesh
  })
  const contact = new T.Group()
  contact.add(...discs)
  scene.add(shadow, contact)
  shadow.visible = contact.visible = false
  const fallback = [
    new T.Vector3(-0.54, 0, -0.53),
    new T.Vector3(0.54, 0, -0.53),
    new T.Vector3(-0.54, 0, 0.53),
    new T.Vector3(0.54, 0, 0.53),
  ]
  const pos = floor.attributes.position
  const offset = new T.Vector3(3.8, 5, 3.2)
  return {
    contactMap: tex,
    update(p: T.Vector3, yaw: number, wheels: Wheels) {
      contact.position.set(p.x, 0, p.z)
      contact.rotation.y = yaw
      sun.target.position.copy(p)
      sun.position.copy(p).add(offset)
      shadow.position.set(p.x, 0, p.z)
      for (let i = 0; i < pos.count; i++)
        pos.setY(i, 0.092 + height(p.x + pos.getX(i), p.z + pos.getZ(i)))
      pos.needsUpdate = true
      discs.forEach((mesh, i) => {
        const v = i
          ? (wheels[i - 1]?.center ?? fallback[i - 1])
          : new T.Vector3()
        const w = v.clone().applyAxisAngle(T.Object3D.DEFAULT_UP, yaw)
        mesh.position.set(v.x, 0.094 + height(p.x + w.x, p.z + w.z), v.z)
      })
    },
    distance(m: number) {
      shadow.visible = m < 65
      sun.shadow.autoUpdate = shadow.visible
      sun.shadow.needsUpdate = shadow.visible
      contact.visible = m < 105
    },
    dispose() {
      tex.dispose()
      env.dispose()
      sun.shadow.dispose()
    },
  }
}

// 跟车近景按深度缓冲做轻量景深，焦点锁定车辆。
export function lens(renderer: T.WebGLRenderer) {
  const target = new T.WebGLRenderTarget(1, 1, {
    depthTexture: new T.DepthTexture(1, 1),
    samples: 2,
  })
  const pass = new T.Scene(),
    cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const uniforms = {
    frame: { value: target.texture },
    depth: { value: target.depthTexture },
    pixel: { value: new T.Vector2() },
    focus: { value: 1 },
    near: { value: 0.1 },
    far: { value: 1500 },
  }
  const material = new T.ShaderMaterial({
    uniforms,
    vertexShader: `
 varying vec2 coord;
 void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `
 varying vec2 coord;
 uniform sampler2D frame,depth;
 uniform vec2 pixel;
 uniform float focus,near,far;
 void main(){
   float d=texture2D(depth,coord).x;
   float z=near*far/(far-d*(far-near));
   float r=smoothstep(.9,focus*.75+1.,abs(z-focus))*2.7;
   vec3 rgb=texture2D(frame,coord).rgb;
   if(r>.08){
     for(int i=0;i<12;i++){
       float a=float(i)*2.4;
       rgb+=texture2D(frame,coord+pixel*r*sqrt((float(i)+1.)/12.)*vec2(cos(a),sin(a))).rgb;
     }
     rgb/=13.;
   }
   gl_FragColor=vec4(rgb,1.);
   #include <colorspace_fragment>
 }`,
  })
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), material)
  pass.add(quad)
  return {
    render(scene: T.Scene, camera: T.PerspectiveCamera, distance: number) {
      const size = renderer.getDrawingBufferSize(new T.Vector2())
      target.setSize(size.x, size.y)
      uniforms.pixel.value.set(1 / size.x, 1 / size.y)
      uniforms.focus.value = distance
      uniforms.near.value = camera.near
      uniforms.far.value = camera.far
      renderer.setRenderTarget(target)
      renderer.render(scene, camera)
      renderer.setRenderTarget(null)
      renderer.render(pass, cam)
    },
    dispose() {
      target.dispose()
      quad.geometry.dispose()
      material.dispose()
    },
  }
}

// 导出时在世界坐标中固定光源和阴影纹理，镜头移动时不会带着地面阴影游动。
export function movieLighting(scene: T.Scene, scenery: T.Mesh[], span: number, maxSize: number,
  surfaces?: { grass: T.CanvasTexture; asphalt: T.CanvasTexture },
) {
  const maps = new Map<T.Texture, T.Texture>()
  if (surfaces) for (const source of [surfaces.grass, surfaces.asphalt]) {
    const map = surfaceMap(source, source === surfaces.asphalt)
    if (map !== source) maps.set(source, map)
  }
  const sun = new T.DirectionalLight(0xffefdb, 4.2)
  sun.castShadow = true
  sun.position.set(span, span * 0.60, span * 0.65)
  const reach = span * 0.71
  Object.assign(sun.shadow.camera, {
    left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: span * 2.4,
  })
  sun.shadow.camera.updateProjectionMatrix()
  const size = Math.min(4096, maxSize)
  sun.shadow.mapSize.set(size, size)
  sun.shadow.normalBias = 0.025
  sun.shadow.bias = -0.00008
  const sky = new T.HemisphereLight(0xc1d9ff, 0x947d72, 0.84)
  const previous = scene.children.filter(o => o instanceof T.Light || (o instanceof T.Mesh && o.material instanceof T.ShadowMaterial))
  const intensity = scene.environmentIntensity
  scene.environmentIntensity = 0.47
  scene.remove(...previous)
  scene.add(sun, sky)
  const reset = scenery.map(mesh => {
    const { material, castShadow, receiveShadow } = mesh
    if (material instanceof T.MeshBasicMaterial && !material.transparent) {
      if (!mesh.geometry.hasAttribute('normal')) mesh.geometry.computeVertexNormals()
      const pavement = material.map === surfaces?.asphalt
      const map = material.map && (maps.get(material.map) ?? material.map)
      mesh.material = new T.MeshStandardMaterial({
        color: material.color, map, side: material.side,
        vertexColors: material.vertexColors, roughness: pavement ? 0.99 : 0.96,
        bumpMap: pavement ? map : null, bumpScale: 0.032,
        envMapIntensity: pavement ? 0.07 : 0.06,
      })
    }
    if (!Array.isArray(material) && !material.transparent) {
      mesh.receiveShadow = true
      mesh.castShadow = mesh.geometry.type !== 'PlaneGeometry' && !('map' in material && material.map)
    }
    return () => {
      if (mesh.material !== material && !Array.isArray(mesh.material)) mesh.material.dispose()
      Object.assign(mesh, { material, castShadow, receiveShadow })
    }
  })
  return () => {
    maps.forEach(map => map.dispose())
    reset.forEach(restore => restore())
    scene.remove(sun, sky)
    scene.add(...previous)
    scene.environmentIntensity = intensity
    sun.shadow.dispose()
  }
}

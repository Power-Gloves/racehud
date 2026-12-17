import * as T from 'three'
import type { Look } from './Appearance'

const interval = 20
const steps = 10000 / interval + 1
export function createTrail(height: (x: number, z: number) => number) {
  const geometry = new T.PlaneGeometry(1, 1, 1, steps)
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    uniforms: {
      viewport: { value: new T.Vector2(1, 1) },
      pixels: { value: 0 },
      ink: { value: new T.Color() },
      alpha: { value: 1 },
      pattern: { value: 0 },
      effect: { value: 0 },
    },
    vertexShader: `
    varying vec2 coord; varying float strength;
    attribute float fade;
    attribute vec3 tangentDir;
    uniform float pixels;
    uniform vec2 viewport;
    void main(){
      coord=uv; strength=fade;
      mat4 mvp=projectionMatrix*modelViewMatrix;
      vec4 clip=mvp*vec4(position,1.);
      if(pixels>0.){
        vec4 v=mvp*vec4(tangentDir,0.);
        vec2 axis=(v.xy*clip.w-clip.xy*v.w)*viewport;
        vec2 normal=vec2(axis.y,-axis.x)/max(length(axis),.00001);
        clip.xy+=normal*uv.x*pixels*clip.w/viewport;
      }
      gl_Position=clip;
    }`,
    fragmentShader: `
    uniform vec3 ink;
    uniform float alpha;
    uniform int pattern,effect;
    varying vec2 coord; varying float strength;
    void main(){
      float x=abs(coord.x);
      float d=pattern==1 ? abs(x-.73)/.27 : x;
      float aa=clamp(fwidth(coord.x)*.55*(pattern==1?3.7:1.),.01,.99);
      float mask=1.-smoothstep(1.-aa,1.+aa,d);
      vec3 rgb=ink;
      if(effect==1){
        mask=max(mask*.82,exp(-.64*d*d));
          rgb=mix(ink,vec3(1.),.82*exp(-5.*d*d));
      }
      if(pattern==2) mask*=1.-smoothstep(.29,.36,abs(fract(coord.y/3.2)-.5));
      gl_FragColor=vec4(rgb,mask*alpha*strength);
      #include <colorspace_fragment>
    }`,
  })
  // 每帧按日志时间重建，拖动和倒放时不会残留未来位置。
  const line = new T.Mesh(geometry, material)
  line.frustumCulled = false
  const fade = new T.BufferAttribute(new Float32Array((steps + 1) * 2), 1)
  geometry.setAttribute('fade', fade)
  const tangent = new T.BufferAttribute(new Float32Array((steps + 1) * 6), 3)
  geometry.setAttribute('tangentDir', tangent)
  function update(
    at: (t: number) => T.Vector3,
    time: number,
    start: number,
    look: Look,
    rear: number,
  ) {
    line.visible = look.enabled && time > start
    if (!line.visible) return
    const u = material.uniforms
    u.ink.value.set(look.color)
    u.alpha.value = look.opacity / 100
    u.pattern.value = look.style === '双轨' ? 1 : look.style === '虚线' ? 2 : 0
    u.effect.value = look.effect === '霓虹' ? 1 : 0
    const fine = look.effect === '细线'
    u.pixels.value = fine ? look.pixels * (look.style === '双轨' ? 2.5 : 1) : 0
    const span = look.seconds * 1000,
      available = Math.min(time - start, span)
    // 将历史顶点固定在日志时间网格上，避免随着播放帧移动而改变形状。
    const first = (time - start) % interval || interval
    const count = 1 + Math.max(0, Math.ceil((available - first) / interval))
    const { position, uv } = geometry.attributes
    // 以每个采样点的车尾为基准，避免穿过镂空车架。
    const tail = (t: number) => {
      const heading = at(t + 200)
        .sub(at(t - 200))
        .normalize()
      return at(t).addScaledVector(heading, -rear)
    }
    const spread = fine ? 2 : look.effect === '霓虹' ? 2.6 : 1.08
    const points: T.Vector3[] = []
    const ageAt = (i: number) =>
      i === 0 ? 0 : Math.min(first + (i - 1) * interval, available)
    for (let i = 0; i <= count; i++) points.push(tail(time - ageAt(i)))
    let distance = 0
    for (let i = 0; i <= count; i++) {
      const age = ageAt(i),
        a = points[i]
      if (i) distance += a.distanceTo(points[i - 1])
      const dir = points[Math.max(0, i - 2)]
        .clone()
        .sub(points[Math.min(count, i + 2)])
        .normalize()
      const f = age / span
      const width = fine
        ? 0
        : look.width * (look.effect === '渐隐' ? 1 - 0.7 * f : 1)
      for (let j = 0; j < 2; j++) {
        const x = (2 * j - 1) * spread,
          w = x * width * 0.5,
          k = 2 * i + j
        const xw = a.x + dir.z * w,
          zw = a.z - dir.x * w
        position.setXYZ(k, xw, 0.102 + height(xw, zw), zw)
        tangent.setXYZ(k, dir.x, 0, dir.z)
        uv.setXY(k, x, distance)
        fade.setX(
          k,
          fine
            ? 1 - T.MathUtils.smoothstep(f, 0.78, 1)
            : look.effect === '实色'
              ? 1
              : 1 - f,
        )
      }
    }
    geometry.setDrawRange(0, count * 6)
    tangent.needsUpdate = true
    position.needsUpdate = uv.needsUpdate = fade.needsUpdate = true
  }
  return { line, update }
}

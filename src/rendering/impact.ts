import * as T from 'three'
import type { Impact } from '../simulation/vehicle'
import type { Race } from '../simulation/race'
import { sample } from '../app/track'
import { Random } from './world/mesh'

const capacity = 144
const SPARK = 0,
  CARBON = 1,
  HAZE = 2

// Project the velocity onto the image plane so grazing sparks streak along
// their flight path, while the small carbon pieces tumble independently.
function material() {
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { pixels: { value: 400 } },
    vertexShader: `
      uniform float pixels;
      attribute vec4 flight;
      attribute vec3 appearance;
      varying vec2 axis;
      varying vec3 params;
      void main(){
        vec4 p = modelViewMatrix * vec4(position,1.);
        gl_Position = projectionMatrix*p;
        vec3 v = mat3(modelViewMatrix)*flight.xyz;
        vec2 projected = v.xy + p.xy * v.z/max(.2,-p.z);
        float spin = appearance.z + 10.*flight.w;
        float kind = appearance.x;
        axis = kind < .5 ? normalize(projected+vec2(.0001)) : vec2(cos(spin),sin(spin));
        float metres = kind < .5 ? clamp(.05+.013*length(projected),.06,.31)
                     : kind < 1.5 ? .066 : .22+.88*(1.-flight.w);
        gl_PointSize = clamp(pixels*projectionMatrix[1][1]*metres*appearance.y/max(1.,-p.z),2.,200.);
        params = vec3(kind, flight.w, gl_PointSize);
      }`,
    fragmentShader: `
      varying vec2 axis;
      varying vec3 params;
      void main(){
        vec2 uv = (gl_PointCoord - .5) * vec2(2.,-2.);
        float x = dot(uv,axis), y = dot(uv,vec2(-axis.y,axis.x));
        float life = params.y;
        if(params.x < .5){
          float edge = abs(y)*min(8.,params.z*.64);
          float head = 1.-smoothstep(.76,1.,abs(x));
          float core = exp(-edge*edge*2.)*head;
          float glow = .32*exp(-dot(uv,uv)*4.);
          vec3 hot = mix(vec3(2.4,.32,.025),vec3(5.,2.8,.86),life*(.55+.45*x));
          gl_FragColor = vec4(hot, min(1.,core*(.7+.5*x)+glow)*smoothstep(.0,.44,life));
        } else if(params.x < 1.5){
          float facet = abs(x+.21*y)+abs(2.3*y);
          float light = .018+.17*pow(abs(axis.x),8.);
          gl_FragColor = vec4(light,light,light*1.07,(1.-smoothstep(.7,1.,facet))*smoothstep(.0,.34,life));
        } else {
          float mask = max(0.,1.-dot(uv,uv));
          gl_FragColor = vec4(.54,.5,.44,.26*mask*mask*life);
        }
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
}

function particle() {
  return {
    position: new T.Vector3(),
    velocity: new T.Vector3(),
    kind: SPARK,
    floor: 0,
    slope: 0,
    scale: 0,
    phase: 0,
    life: 0,
    left: 0,
  }
}

function advance(p: ReturnType<typeof particle>, dt: number) {
  p.left -= dt
  if (p.left <= 0) return
  p.position.addScaledVector(p.velocity, dt)
  p.floor += p.slope * dt
  if (p.kind === HAZE) {
    p.velocity.multiplyScalar(Math.exp(-dt * 4))
    p.velocity.y += 3 * dt
    return
  }
  p.position.y -= 4.905 * dt * dt
  p.velocity.y -= 9.81 * dt
  if (p.position.y <= p.floor) {
    p.position.y = p.floor
    p.velocity.y = p.slope + Math.abs(p.velocity.y - p.slope) * 0.31
    p.velocity.x *= 0.72
    p.velocity.z *= 0.72
    p.slope *= 0.72
  }
}

export function createImpacts(scene: T.Scene) {
  const rng = new Random(938)
  const pool = Array.from({ length: capacity }, particle)
  const geometry = new T.BufferGeometry()
  function attribute(name: string, size: number) {
    const data = new T.BufferAttribute(new Float32Array(capacity * size), size).setUsage(T.DynamicDrawUsage)
    geometry.setAttribute(name, data)
    return data
  }
  const points = attribute('position', 3)
  const flight = attribute('flight', 4)
  const appearance = attribute('appearance', 3)
  const cloud = new T.Points(geometry, material())
  cloud.frustumCulled = false
  cloud.visible = false
  cloud.onBeforeRender = (renderer) => {
    cloud.material.uniforms.pixels.value = (renderer.getRenderTarget()?.height ?? renderer.domElement.height) / 2
  }
  scene.add(cloud)
  let cursor = 0
  let kick = 0
  let lastRace: Race | undefined
  let lastId: number | undefined

  function burst(hit: Impact, speed: number) {
    const { x, y, z, heading, pitch } = sample(hit.s, hit.offset)
    const sin = Math.sin(heading),
      cos = Math.cos(heading)
    const wall = hit.kind === 'wall'
    const force = hit.strength
    const count = Math.ceil((wall ? 46 : 31) * force)
    for (let i = 0; i < count; i++) {
      const p = pool[cursor++ % capacity]
      const scatter = 0.25 + force * 0.75
      p.kind = i % 5 === 0 ? HAZE : rng.next() < (wall ? 0.85 : 0.3) ? SPARK : CARBON
      const normal = wall ? -hit.side * rng.between(0.5, 6) : rng.between(-4.5, 4.5)
      const across = normal * scatter
      const forward = speed * rng.between(0.32, 0.9) + scatter * rng.between(-5, 7)
      p.scale = rng.between(0.6, 1.4)
      p.phase = rng.between(0, Math.PI * 2)
      p.life = p.left = rng.between(0.16, 0.32) * (p.kind === SPARK ? 1 : 1.8)
      p.floor = y + 0.024
      p.slope = forward * Math.tan(pitch)
      p.position.set(x, y + rng.between(0.12, 0.46), z)
      const lift = p.kind === HAZE ? 0.82 : rng.between(-1.1, 4.8) * scatter
      p.velocity.set(sin * forward + cos * across, p.slope + lift, -cos * forward + sin * across)
    }
  }

  return (race: Race, dt: number, reset: boolean) => {
    const hit = race.impact
    if (reset || race !== lastRace || (!hit && lastId !== undefined)) {
      if (cloud.visible) for (const p of pool) p.left = 0
      cloud.visible = false
      geometry.setDrawRange(0, 0)
      lastRace = race
      lastId = reset ? hit?.id : undefined
      kick = 0
      if (reset) return kick
    }
    if (cloud.visible) for (const p of pool) if (p.left > 0) advance(p, dt)
    kick *= Math.exp(-14 * dt)
    if (kick < 0.002) kick = 0
    if (hit && hit.id !== lastId) {
      lastId = hit.id
      kick = Math.max(kick, hit.strength)
      burst(hit, race.player.speed)
    } else if (!cloud.visible) return kick

    let n = 0
    for (const p of pool) {
      if (p.left <= 0) continue
      points.setXYZ(n, p.position.x, p.position.y, p.position.z)
      flight.setXYZW(n, p.velocity.x, p.velocity.y, p.velocity.z, p.left / p.life)
      appearance.setXYZ(n++, p.kind, p.scale, p.phase)
    }
    cloud.visible = n > 0
    geometry.setDrawRange(0, n)
    points.needsUpdate = flight.needsUpdate = appearance.needsUpdate = true
    return kick
  }
}

import * as T from 'three'
import type { Driver } from '../../simulation/vehicle'
import { roadLimits, SHOULDER_EDGE } from '../../simulation/limits'
import { activeTrack, sample } from '../../app/track'
import { Random } from './mesh'

const capacity = 192

// A single batch contains both ballistic fragments and expanding soft dust.
export function createSpray(scene: T.Scene) {
  const random = new Random(601)
  const particles = Array.from({ length: capacity }, () => ({
    point: new T.Vector3(),
    motion: new T.Vector3(),
    tint: new T.Color(),
    remaining: 0,
    life: 0,
    dust: false,
    smoke: false,
  }))
  const geometry = new T.BufferGeometry()
  const positions = new T.BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(T.DynamicDrawUsage)
  const colors = new T.BufferAttribute(new Float32Array(capacity * 4), 4).setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('position', positions)
  geometry.setAttribute('tint', colors)
  const cloud = new T.Points(
    geometry,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `
      attribute vec4 tint;
      varying vec4 shade;
      void main() {
        shade=tint;
        vec4 p=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*p;
        float size = tint.w < 0. ? 200. + 545.*(1.+tint.w) : 26.;
        gl_PointSize=clamp(size/max(1.,-p.z),1.,220.);
      }`,
      fragmentShader: `
      varying vec4 shade;
      void main() {
        vec2 uv=gl_PointCoord*2.-1.;
        float mask=max(0.,1.-dot(uv,uv));
        float swirl=.82+.18*sin(uv.x*8.+shade.w*4.)*cos(uv.y*10.+uv.x*4.);
        float alpha = shade.w < 0. ? .23*mask*mask*swirl : smoothstep(.16,.52,mask);
        gl_FragColor=vec4(shade.rgb,alpha*abs(shade.w));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    })
  )
  cloud.frustumCulled = false
  cloud.visible = false
  scene.add(cloud)
  const carry = [0, 0]
  let next = 0
  let lastSpeed = 0
  let heavyBraking = 0

  function emit(driver: Driver, dt: number, index: number, lockup: boolean) {
    const side = index ? 1 : -1
    const offset = driver.offset + 0.802 * side * Math.cos(driver.yaw) - 1.84 * Math.sin(driver.yaw)
    const s = driver.s - 1.84 * Math.cos(driver.yaw) - 0.802 * side * Math.sin(driver.yaw)
    const limits = Math.abs(offset) > SHOULDER_EDGE ? roadLimits(s, activeTrack) : null
    const surface = limits ? (offset < 0 ? limits.leftSurface : limits.rightSurface) : 'asphalt'
    const smoke = surface === 'asphalt'
    if (smoke && !lockup) return
    const wheel = sample(s, offset)
    const angle = wheel.heading + driver.yaw
    const grass = surface === 'grass' && activeTrack.id !== 'dunes'
    const cloudColor = smoke ? 0xd7dfea : grass ? 0xa6946f : 0xe3bd8e
    const debrisColor = grass ? 0x859446 : 0xbc895f
    carry[index] += dt * (smoke ? 42 : Math.min(190, driver.speed * 4))
    while (carry[index] >= 1) {
      carry[index]--
      const part = particles[next++ % capacity]
      part.smoke = smoke
      part.dust = smoke || random.next() < (grass ? 0.24 : 0.42)
      const forward = driver.speed * random.between(0.2, 0.63)
      const across = side * random.between(-1.2, 3.4)
      const lift = random.between(0.8, 3.45)
      part.motion.set(
        Math.sin(angle) * forward + Math.cos(angle) * across,
        forward * wheel.pitch + (part.dust ? 0.85 : lift),
        -Math.cos(angle) * forward + Math.sin(angle) * across
      )
      // Distribute new fragments over the distance covered since the last frame.
      const trail = (driver.speed - forward) * random.between(0, dt)
      part.point
        .set(
          wheel.x - Math.sin(angle) * trail,
          wheel.y + random.between(0.07, 0.21) - trail * wheel.pitch,
          wheel.z + Math.cos(angle) * trail
        )
        .addScaledVector(part.motion, -dt)
      part.life = part.remaining = smoke
        ? 0.29
        : part.dust
          ? random.between(0.34, 0.54)
          : Math.min(0.36, lift * 0.19)
      part.tint
        .setHex(part.dust ? cloudColor : debrisColor)
        .multiplyScalar(random.between(part.dust ? 0.72 : 0.33, 1.16))
    }
  }

  return (driver: Driver, dt: number, reset: boolean) => {
    if (reset) {
      if (cloud.visible) for (const part of particles) part.remaining = 0
      carry.fill(0)
      lastSpeed = driver.speed
      heavyBraking = 0
      geometry.setDrawRange(0, 0)
      cloud.visible = false
      return
    }
    // The initial weight transfer can briefly unload the rear tyres.
    const braking = driver.braking && driver.speed > 24 && lastSpeed - driver.speed > dt * 17
    lastSpeed = driver.speed
    if (dt > 0) heavyBraking = braking ? heavyBraking + dt : 0
    const lockup = braking && heavyBraking <= 0.16
    const emitting = driver.speed > 1 && dt > 0 && (lockup || Math.abs(driver.offset) > SHOULDER_EDGE - 2.1)
    if (!cloud.visible && !emitting) return
    if (emitting) for (let i = 0; i < 2; i++) emit(driver, Math.min(0.06, dt), i, lockup)
    let count = 0
    for (const part of particles) {
      if (part.remaining <= 0) continue
      part.remaining -= dt
      if (part.remaining <= 0) continue
      part.point.addScaledVector(part.motion, dt)
      if (!part.dust) part.motion.y -= 9.81 * dt
      else {
        part.motion.multiplyScalar(Math.exp(-dt * (part.smoke ? 5 : 3)))
        part.motion.y += (part.smoke ? 4 : 2.4) * dt
      }
      const { x, y, z } = part.point
      const { r, g, b } = part.tint
      positions.setXYZ(count, x, y, z)
      colors.setXYZW(count++, r, g, b, ((part.dust ? -1 : 1) * part.remaining) / part.life)
    }
    cloud.visible = count > 0
    geometry.setDrawRange(0, count)
    positions.needsUpdate = colors.needsUpdate = true
  }
}

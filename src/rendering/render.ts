import * as T from 'three'
import { buildWorld } from './world'
import { createCar } from './car'
import { type Driver } from '../simulation/vehicle'
import { type Race } from '../simulation/race'
import { activeTrack, sample } from '../app/track'
import { roadLimits, surfaceAt } from '../simulation/limits'
import { createLine } from './line'
import { createImpacts } from './impact'
import { createMirrors } from './mirrors'
import { createSpray } from './world/spray'
import { Lens } from './lens'
import { adjustScale } from './scale'
import type { Lobby } from '../net/protocol'

const lights = {
  costa: {
    direction: new T.Vector3(-260, 185, 350),
    fog: new T.Fog(0xf4dac4, 90, 1150),
    sun: 0xffe1bc,
    intensity: 3.1,
    sky: 0xe6f3ff,
    ground: 0xd2b59b,
  },
  alpine: {
    direction: new T.Vector3(-180, 325, 210),
    fog: new T.Fog(0xd2e1ee, 95, 1350),
    sun: 0xfff4df,
    intensity: 3.25,
    sky: 0xd9edff,
    ground: 0xacc698,
  },
  dunes: {
    direction: new T.Vector3(240, 112, 360),
    fog: new T.Fog(0xffc890, 55, 1050),
    sun: 0xffc581,
    intensity: 4,
    sky: 0xffece1,
    ground: 0xe2ad93,
  },
}[activeTrack.id]
const sunlight = lights.direction.setLength(95)
const grid = [
  [0xef2016, 7],
  [0x1688fe, 22],
  [0xff9508, 18],
  [0x00aba0, 38],
  [0xf1f3fe, 14],
  [0x6549fa, 63],
]
const target = new T.Vector3()
const vertical = new T.Vector3(0, 1, 0)

export function lightRig(scene: T.Scene) {
  scene.fog = lights.fog
  const sun = new T.DirectionalLight(lights.sun, lights.intensity)
  sun.position.copy(sunlight)
  sun.castShadow = true
  sun.shadow.mapSize.setScalar(2048)
  sun.shadow.bias = -0.00014
  sun.shadow.normalBias = 0.012
  Object.assign(sun.shadow.camera, { near: 5, far: 190 })
  scene.add(new T.HemisphereLight(lights.sky, lights.ground, 1.05), sun, sun.target)
  return sun
}

// Bake the actual pit lane into a filtered HDR environment once. The paint and
// visor then reflect the stands, horizon, sunlight and asphalt at racing cost.
function reflections(renderer: T.WebGLRenderer, scene: T.Scene) {
  const cube = new T.WebGLCubeRenderTarget(256, { type: T.HalfFloatType })
  const camera = new T.CubeCamera(0.15, 2000, cube)
  camera.position.y = 1.05
  camera.update(renderer, scene)
  const filter = new T.PMREMGenerator(renderer)
  scene.environment = filter.fromCubemap(cube.texture).texture
  scene.environmentIntensity = 0.72
  filter.dispose()
  cube.dispose()
}

export class RacingView {
  private renderer: T.WebGLRenderer
  private lens = new Lens()
  private camera = new T.PerspectiveCamera(55, 1, 0.065, 2000)
  private scene = new T.Scene()
  private mirrors: ReturnType<typeof createMirrors>
  private drawLine = createLine(this.scene)
  private impacts = createImpacts(this.scene)
  private spray = createSpray(this.scene)
  private sun = lightRig(this.scene)
  private cars: ReturnType<typeof createCar>[]
  private scale = 1.2
  private quality = 'auto'
  private sampleTime = 0
  private frames = 0
  private showcase = true
  private width = 0
  private height = 0
  private cameraSide = 0
  private dirty = true
  private room?: Lobby
  private names = new Map<number, HTMLElement>()

  constructor(canvas: HTMLCanvasElement) {
    const renderer = (this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    }))
    renderer.toneMapping = T.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.1
    renderer.shadowMap.type = T.PCFSoftShadowMap
    buildWorld(this.scene)
    reflections(renderer, this.scene)
    renderer.shadowMap.enabled = true
    this.cars = grid.map(([color, number], i) => {
      const model = createCar(color, number, i === 0)
      this.scene.add(model.root)
      return model
    })
    this.mirrors = createMirrors(this.scene, this.cars[0].root)
    this.resize()
    window.addEventListener('resize', () => this.resize())
  }

  setQuality(quality: string) {
    this.quality = quality
    this.scale = quality === 'low' ? 0.8 : quality === 'high' ? 2 : 1.2
    this.sampleTime = this.frames = 0
    this.resize()
  }

  recover(driver: Driver) {
    this.cameraSide = 0
    this.spray(driver, 0, true)
  }

  clearTraffic() {
    if (!this.room) return
    this.room = undefined
    for (const tag of this.names.values()) tag.remove()
    this.names.clear()
    this.cars.forEach((car, i) => car.setLivery(grid[i][0], grid[i][1]))
    this.dirty = true
  }

  traffic(room: Lobby, self: number) {
    if (this.room === room) return
    this.room = room
    const hud = document.getElementById('hud')!
    for (const [i, car] of this.cars.entries()) {
      const slot = i === 0 ? self : i <= self ? i - 1 : i
      const [color, number] = grid[slot]
      car.setLivery(color, number)
      if (!i) continue
      const member = room.members.find(m => m.slot === slot)
      if (!member) continue
      const tag = this.names.get(i) ?? document.createElement('bdi')
      tag.className = 'driver-tag'
      tag.style.borderLeftColor = '#' + color.toString(16).padStart(6, '0')
      tag.textContent = member.name + (member.connected ? '' : ' ···')
      tag.hidden = true
      this.names.set(i, tag)
      hud.append(tag)
    }
  }

  private drawNames() {
    if (!this.names.size) return
    this.camera.updateMatrixWorld()
    for (const [i, tag] of this.names) {
      const car = this.cars[i].root
      const distance = car.position.distanceTo(this.camera.position)
      target.copy(car.position)
      target.y += 1.68
      target.project(this.camera)
      tag.hidden = !car.visible || distance > 140 || target.z < 0 || target.z > 1 ||
        Math.abs(target.x) > 0.94 || Math.abs(target.y) > 0.9
      if (!tag.hidden) {
        const x = (target.x + 1) * this.width * 0.5
        const y = (1 - target.y) * this.height * 0.5
        tag.style.transform = `translate(${x}px,${y}px) translate(-50%, -100%)`
        tag.style.opacity = String(Math.min(1, (140 - distance) / 42))
      }
    }
  }

  private resize() {
    this.width = window.innerWidth
    this.height = window.innerHeight
    const limit = this.quality === 'high' ? 5.5e6 : this.quality === 'low' ? 1.2e6 : 3.1e6
    const ratio = Math.min(this.scale, Math.sqrt(limit / (this.width * this.height)))
    this.renderer.setSize(Math.round(this.width * ratio), Math.round(this.height * ratio), false)
    this.camera.aspect = this.width / this.height
    this.dirty = true
  }

  private adapt(dt: number) {
    if (this.quality !== 'auto' || dt <= 0 || dt > 0.15) return
    this.sampleTime += dt
    this.frames++
    if (this.sampleTime < 2) return
    const next = adjustScale(this.scale, (1000 * this.sampleTime) / this.frames)
    this.sampleTime = this.frames = 0
    if (next !== this.scale) {
      this.scale = next
      this.resize()
    }
  }

  private placeCar(car: Driver, index: number, dt: number) {
    const { root, update } = this.cars[index]
    const p = sample(car.s, car.offset)
    root.position.set(p.x, p.y + 0.004, p.z)
    root.rotation.set(p.pitch, -p.heading - car.yaw, 0, 'YXZ')
    update(car.speed, car.steer, car.braking, dt)
  }

  private showroom(t: number) {
    const camera = this.camera
    const aspect = this.width / this.height
    const angle = 0.78 + Math.sin(t * 0.106) * 0.068
    camera.position.set(-6.2 * Math.sin(angle), 1.265 + 0.095 * Math.sin(t * 0.13), -6.2 * Math.cos(angle))
    camera.up.copy(vertical)
    camera.lookAt(0, 0.58, -0.14)
    const horizontal = aspect < 1.2 ? 74 : 71
    camera.fov = (360 / Math.PI) * Math.atan(Math.tan((horizontal * Math.PI) / 360) / aspect)
    camera.setViewOffset(
      this.width,
      this.height,
      -this.width * 0.215,
      -this.height * 0.01,
      this.width,
      this.height
    )
  }

  private follow(driver: Driver, dt: number, onboard: boolean) {
    const camera = this.camera
    const velocity = driver.speed / 89
    const surface = surfaceAt(driver.s, driver.offset, activeTrack)
    const kerb = Math.abs(driver.offset) > 7.1 && Math.abs(driver.offset) < 10.2
    const rough = surface === 'gravel' ? 0.065 : surface === 'grass' ? 0.042 : kerb ? 0.025 : 0.004
    const vibration = rough * velocity * Math.sin(driver.s * 1.7)
    const delta = driver.yaw - this.cameraSide
    this.cameraSide += Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-9 * dt))
    const pose = sample(driver.s, driver.offset)
    if (onboard) {
      camera.position
        .set(0, 0.914 + vibration * 0.2, -0.068)
        .applyQuaternion(this.cars[0].root.quaternion)
        .add(this.cars[0].root.position)
      camera.rotation.set(pose.pitch - 0.135, -pose.heading - driver.yaw, 0, 'YXZ')
      camera.fov = 67 + velocity * 5
    } else {
      // The car heading drives the camera. Looking along the track here would
      // make a straight-moving car appear to turn as the road bends away.
      const side = this.cameraSide
      const distance = 6.1 + velocity * 0.4
      const along = Math.cos(side) * distance
      const bounds = roadLimits(driver.s - along, activeTrack)
      const offset = T.MathUtils.clamp(
        driver.offset - distance * Math.sin(side),
        -bounds.left + 1,
        bounds.right - 1
      )
      camera.position.set(
        pose.x - along * Math.sin(pose.heading) + (offset - driver.offset) * Math.cos(pose.heading),
        pose.y + 2.02 - pose.pitch * along + vibration,
        pose.z + along * Math.cos(pose.heading) + (offset - driver.offset) * Math.sin(pose.heading)
      )
      const heading = pose.heading + side
      target.set(
        pose.x + Math.sin(heading) * 12,
        pose.y + 12 * pose.pitch - 0.79,
        pose.z - Math.cos(heading) * 12
      )
      camera.lookAt(target)
      camera.rotateZ(-driver.steer * 0.023 * velocity)
      camera.fov = 50 + velocity * 7
    }
    camera.updateProjectionMatrix()
  }

  draw(race: Race, menu: boolean, onboard: boolean, line: boolean, t: number, dt: number, freeze: boolean) {
    if (freeze && !this.dirty && menu === this.showcase) return
    const renderer = this.renderer
    const sun = this.sun
    if (this.showcase !== menu || this.dirty) {
      this.showcase = menu
      this.dirty = false
      this.cameraSide = 0
      this.camera.clearViewOffset()
      this.cars.forEach(({ root }, i) => {
        root.visible = !menu || i === 0
      })
      const range = menu ? 11 : 34
      Object.assign(sun.shadow.camera, { left: -range, right: range, bottom: -range, top: range })
      sun.shadow.camera.updateProjectionMatrix()
      renderer.shadowMap.autoUpdate = !menu
      renderer.shadowMap.needsUpdate = true
    }
    this.cars[0].setOnboard(!menu && onboard)
    this.placeCar(race.player, 0, dt)
    this.drawLine(race.player, !menu && line)
    const kick = this.impacts(race, dt, menu || race.raceElapsed === 0)
    this.spray(race.player, dt, menu || race.raceElapsed === 0)
    if (menu) {
      this.showroom(t)
    } else {
      this.adapt(dt)
      race.rivals.forEach((driver, i) => {
        this.cars[i+1].root.visible = !driver.inactive
        if (!driver.inactive) this.placeCar(driver, i + 1, dt)
      })
      this.follow(race.player, dt, onboard)
      if (kick > 0) {
        const side = race.impact?.side ?? 1
        this.camera.rotateZ(side * kick * 0.034 * Math.sin(t * 61))
        this.camera.rotateX(kick * 0.018 * Math.cos(t * 79))
      }
    }
    if (!menu) this.drawNames()
    sun.target.position.copy(this.cars[0].root.position)
    sun.position.copy(sun.target.position).add(sunlight)
    this.mirrors(renderer, !menu && onboard && this.quality !== 'low', t)
    if (this.quality === 'low' || this.scale < 1) renderer.render(this.scene, this.camera)
    else this.lens.draw(renderer, this.scene, this.camera, menu, race.player.speed)
  }
}

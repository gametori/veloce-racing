import * as THREE from 'three'
import { HALF_WIDTH, type Track } from '../../simulation/track'
import { Random } from './mesh'
import { racingPath } from '../../simulation/guidance'

// Match old tyre deposits to the ideal path whether or not the driver
// enables the overlay. Braking and lateral load polish the surface.
export function wearProfile(track: Track) {
  const path = racingPath(track)
  return (s: number) => {
    const line = path(s)
    let load = 0
    for (let i = -4; i <= 4; i++) {
      const local = Math.abs(track.sample(s + i * 8).curvature)
      const entry = Math.abs(track.sample(s + i * 8 + 86).curvature)
      load += ((local * 84 + entry * 68) * (5 - Math.abs(i))) / 25
    }
    return { line, load: Math.min(1, load) }
  }
}

const width = 384,
  height = 8192
const perMeter = width / (HALF_WIDTH * 2)

// One full-lap texture packs darkening (red) with polished roughness (green).
// Longitudinal detail varies by bend, finer aggregate tiles separately.
export function wearMap(track: Track) {
  const data = new Uint8Array(width * height * 2)
  const random = new Random(1240)
  const lane = new Float32Array(height)
  const profile = wearProfile(track)
  for (let row = 0; row < height; row++) {
    const s = (track.length * row) / height
    const { line, load } = profile(s)
    lane[row] = line
    const phase = (row * Math.PI * 2) / height
    const patch = 4 * Math.sin(phase * 47) + 5 * Math.cos(phase * 14)
    for (let i = 0; i < width; i++) {
      const x = (i + 0.5) / perMeter - HALF_WIDTH
      const path = Math.abs(x - line)
      const delta = path - 0.805
      const rubber = (0.34 + 0.66 * load) * (1 / (1 + path * path * 0.45) + 0.56 / (1 + delta * delta * 11))
      const grit = random.next() - 0.5
      const index = (row * width + i) * 2
      data[index] = 240 + patch + grit * 9 - rubber * 50
      data[index + 1] = 210 + patch + grit * 18 - rubber * 39
    }
  }

  brakeMarks(track, lane, data, random)
  const map = new THREE.DataTexture(data, width, height, THREE.RGFormat)
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.wrapT = THREE.RepeatWrapping
  map.channel = 1
  map.needsUpdate = true
  return map
}

function brakeMarks(track: Track, lane: Float32Array, data: Uint8Array, random: Random) {
  // Different lines and slip angles leave feathered, paired brake marks.
  for (const bend of track.bends) {
    for (let n = 0; n < 24; n++) {
      const start = bend + random.between(-133, 68)
      const length = random.between(15, 95)
      const bias = random.between(-1.87, 1.87)
      const slip = random.between(-0.97, 0.97)
      const strength = n % 7 === 0 ? random.between(0.24, 0.46) : random.between(0.032, 0.16)
      const steps = Math.ceil((length * height) / track.length)
      for (let k = 0; k < steps; k++) {
        const row = (Math.floor((start * height) / track.length) + k + height) % height
        const fraction = k / steps
        const fade = Math.min(1, fraction * 6, (1 - fraction) * 3.5)
        const middle = lane[row] + bias + slip * fraction * fraction
        for (const side of [-1, 1]) {
          const centre = (HALF_WIDTH + middle + side * 0.805) * perMeter
          const weight = fade * strength * random.between(0.68, 1)
          for (let i = Math.floor(centre) - 4; i <= centre + 4; i++) {
            if (i < 9 || i >= width - 9) continue
            const j = 2 * (row * width + i)
            const amount = weight * Math.max(0, 1 - ((i - centre) / 4) ** 4)
            data[j] = Math.max(82, data[j] * (1 - amount))
            data[j + 1] = Math.max(123, data[j + 1] - 52 * amount)
          }
        }
      }
    }
  }
}

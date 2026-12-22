import { HALF_WIDTH, type Track } from './track'

export const TOP_SPEED = 89
const profiles = new WeakMap<Track, Float32Array>()

// Leave steering headroom in the suggested speed for corrections and overtakes.
function cornerSpeed(curvature: number) {
  return Math.min(TOP_SPEED, Math.sqrt(14.5 / Math.max(0.001, Math.abs(curvature) - 0.00235)))
}

// Back-propagate the braking distance one metre at a time, including the seam.
function speedProfile(track: Track) {
  const { length, sample } = track
  const targets = new Float32Array(length)
  let v = TOP_SPEED
  const deceleration = 20
  for (let i = length * 2 - 1; i >= 0; i--) {
    v = Math.min(cornerSpeed(sample(i).curvature), Math.sqrt(v * v + 2 * deceleration))
    targets[i % length] = v
  }
  profiles.set(track, targets)
  return targets
}

export function targetAt(s: number, track: Track) {
  const profile = profiles.get(track) ?? speedProfile(track)
  const { length } = track
  return profile[((Math.floor(s) % length) + length) % length]
}

export function brakeTarget(s: number, speed: number, track: Track) {
  return targetAt(s + speed * 0.32, track)
}

// 0 = clear, 0.5 = prepare, 1 = brake. A capped straight is safe even at
// maximum speed. Look one car-reaction interval beyond it for an early amber.
export function cueAt(s: number, speed: number, track: Track) {
  const target = brakeTarget(s, speed, track)
  if (speed > target) return 1
  const margin = target - speed
  if (margin >= 11) return 0
  const approaching = Math.min(1, (TOP_SPEED - brakeTarget(s + 20, speed, track)) / 4)
  return (target === TOP_SPEED ? approaching : 1) * 0.65 * (1 - margin / 11)
}

// Each item spans one metre. The averaging window crosses the start line.
function smooth(values: number[], radius: number) {
  const n = values.length
  let sum = 0
  for (let i = -radius; i < radius; i++) sum += values[(i + n) % n]
  return values.map((_, i) => {
    sum += values[(i + radius) % n]
    const average = sum / (2 * radius + 1)
    sum -= values[(i - radius + n) % n]
    return average
  })
}

// Average signed curvature twice for a triangular window. Nearby bends draw
// the line inside, while more distant bends position the car wide. Summing
// both sides lets linked turns share a single line through their transition.
export function racingPath(track: Track) {
  const n = track.length
  const curvature = Array.from({ length: n }, (_, s) => track.sample(s).curvature)
  const bends = smooth(smooth(curvature, 38), 38)
  const path = bends.map((turn, s) => {
    const adjacent = bends[(s + 130) % n] + bends[(s - 130 + n) % n]
    return (HALF_WIDTH - 2.75) * Math.tanh(130 * (turn - 0.57 * adjacent))
  })
  const offsets = smooth(path, 24)
  return (s: number) => {
    const whole = Math.floor(s)
    const i = ((whole % n) + n) % n
    return offsets[i] + (s - whole) * (offsets[(i + 1) % n] - offsets[i])
  }
}

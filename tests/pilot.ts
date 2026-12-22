import type { Race } from '../src/simulation/race'

/** Test driver. Aim at the road ahead and press ordinary left, right or neither. */
export function pilot(race: Race, auto = false) {
  const { sample } = race.track
  const car = race.player
  const p = sample(car.s, car.offset)
  const ahead = sample(car.s + Math.max(12, car.speed * 0.52))
  const delta = Math.atan2(ahead.x - p.x, p.z - ahead.z) - (p.heading + car.yaw)
  const error = Math.atan2(Math.sin(delta), Math.cos(delta))
  const steer = error < -0.029 ? -1 : error > 0.029 ? 1 : 0
  const brake = !auto && race.brakeAdvice
  return { steer, gas: !auto && !brake, brake, auto }
}

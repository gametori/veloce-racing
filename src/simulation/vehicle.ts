import { HALF_WIDTH, type Track } from './track'
import { surfaceAt, wallAt, type Surface } from './limits'
import { targetAt, TOP_SPEED } from './guidance'

export type Impact = {
  id: number
  kind: 'wall' | 'car'
  s: number
  offset: number
  strength: number
  side: -1 | 1
}
export type Contact = Omit<Impact, 'id'>

// Loose ground resists rolling but transmits less tyre force in every direction.
const SURFACES: Record<Surface, { grip: number; resistance: number }> = {
  asphalt: { grip: 1, resistance: 0.01 },
  grass: { grip: 0.6, resistance: 0.14 },
  gravel: { grip: 0.4, resistance: 0.22 },
}
const CAR_LENGTH = 5.5
const CAR_WIDTH = 2.05

export type Driver = {
  /** Unwrapped distance along the circuit in metres, lateral displacement to the right. */
  s: number
  offset: number
  speed: number
  steer: number
  yaw: number
  braking: boolean
  throttle: number
  brakePressure: number
  offTrack: boolean
  blocked: boolean
}

export type Input = { steer: number; gas: boolean; brake: boolean; auto: boolean }

export function driver(s: number, offset: number): Driver {
  return {
    s,
    offset,
    speed: 0,
    steer: 0,
    yaw: 0,
    braking: false,
    throttle: 0,
    brakePressure: 0,
    offTrack: false,
    blocked: false,
  }
}

const clamp = (a: number, min: number, max: number) => Math.min(max, Math.max(min, a))
const signed = (x: number) => clamp(x, -1, 1)
const gap = (track: Track, ds: number) => ds - Math.round(ds / track.length) * track.length
const wrapAngle = (angle: number) =>
  Math.abs(angle) > Math.PI ? Math.atan2(Math.sin(angle), Math.cos(angle)) : angle

function safeSpeed(track: Track, car: Driver, field: Driver[], pace: number) {
  const lookahead = car.speed * 0.18
  let limit = targetAt(car.s + lookahead, track) * pace
  for (const other of field) {
    if (other === car || Math.abs(other.offset - car.offset) > CAR_WIDTH + 0.15) continue
    const distance = gap(track, other.s - car.s)
    if (distance > 0 && distance < 110) {
      const space = distance - CAR_LENGTH - 2.5
      const approach = Math.sqrt(other.speed ** 2 + 2 * 27 * Math.max(0, space))
      limit = Math.min(limit, approach, other.speed + space * 1.2)
    }
  }
  return Math.max(0, limit)
}

function roadAt(track: Track, car: Driver) {
  const { heading, curvature, pitch } = track.sample(car.s)
  const { grip, resistance } = SURFACES[surfaceAt(car.s, car.offset, track)]
  const drag = Math.abs(car.offset) > HALF_WIDTH ? car.speed * resistance : 0
  return { heading, curvature, pitch, grip, drag }
}

type Road = ReturnType<typeof roadAt>

function pedals(car: Driver, dt: number, command: number | Input, road: Road, pace = 1) {
  const v = car.speed
  // At low speeds tyre grip limits launch. Drag dominates near top speed.
  const drive = Math.min(11.2, 17.2 - 0.00193 * v * v) * pace * road.grip
  const brakes = (20 + 0.0016 * v * v) * road.grip
  let acceleration: number
  if (typeof command === 'number') {
    acceleration = clamp((command - v) * 6, -brakes, drive)
    car.braking = acceleration < -4
  } else {
    const coast = -0.72 - 0.00036 * v * v
    acceleration = command.brake ? -brakes : command.gas ? drive : coast
    car.braking = command.brake
  }
  car.speed = clamp(v + (acceleration - road.drag - 9.81 * Math.sin(road.pitch)) * dt, 0, TOP_SPEED)
  car.throttle = Math.max(0, acceleration / drive)
  car.brakePressure = car.braking ? -acceleration / brakes : 0
  return car.brakePressure
}

// A yawed car can touch the barrier with a front or rear corner first.
function clearance(track: Track, s: number, side: number, yaw: number) {
  const extent = (CAR_WIDTH * Math.abs(Math.cos(yaw)) + CAR_LENGTH * Math.abs(Math.sin(yaw))) / 2
  const span = (CAR_LENGTH * Math.abs(Math.cos(yaw)) + CAR_WIDTH * Math.abs(Math.sin(yaw))) / 2
  const wall = Math.min(wallAt(s - span, side, track), wallAt(s, side, track), wallAt(s + span, side, track))
  return wall - extent - 0.12
}

export function checkAfterContact(track: Track, car: Driver) {
  car.offTrack = Math.abs(car.offset) > HALF_WIDTH
  if (!car.offTrack) return
  const limit = clearance(track, car.s, car.offset, car.yaw)
  if (Math.abs(car.offset) > limit) {
    car.offset = Math.sign(car.offset) * limit
    car.speed = 0
    car.blocked = true
  }
}

function turnAwayFromWall(track: Track, car: Driver, steer: number, dt: number) {
  // The car cannot slide along the wall on throttle alone. Allow the driver
  // to pivot away from it, or explicitly reset with Race.recover().
  const side = Math.sign(car.offset)
  car.steer = signed(steer)
  if (car.steer * side >= -0.1) return
  car.yaw = wrapAngle(car.yaw + car.steer * 1.45 * dt)
  car.offset = side * Math.min(Math.abs(car.offset), clearance(track, car.s, side, car.yaw) - 0.08)
  if (car.yaw * side < -0.075) car.blocked = false
}

// End this step at first contact, including where a runoff tapers back in.
function freeTravel(track: Track, car: Driver, along: number, across: number, turn: number) {
  const offset = car.offset + across
  if (Math.abs(offset) <= HALF_WIDTH) return 1
  const overrun = Math.abs(offset) - clearance(track, car.s + along, offset, car.yaw + turn)
  if (overrun <= 0) return 1
  const available = Math.max(0, clearance(track, car.s, car.offset, car.yaw) - Math.abs(car.offset))
  return available / (available + overrun)
}

function steerPlayer(track: Track, car: Driver, dt: number, steering: number, road: Road, brakeLoad: number) {
  const v = car.speed
  if (steering === 0) car.steer = 0
  else car.steer += (signed(steering) - car.steer) * (1 - Math.exp(-22 * dt))
  // Lateral force is limited by tyre grip and aero downforce. Above the
  // limit a tighter bend needs slower entry, even with the wheel at full lock.
  // Braking and cornering share the same tyre contact patches.
  const lateralGrip = (18.5 + 0.00225 * v * v) * road.grip * Math.sqrt(1 - 0.66 * brakeLoad ** 2)
  const yawRate = Math.min(v / 18, lateralGrip / Math.max(1, v))
  const turn = car.steer * yawRate * dt
  const travel = v * dt
  const forward = (travel * Math.cos(car.yaw)) / (1 - car.offset * road.curvature)
  const midYaw = car.yaw + (turn - forward * road.curvature) / 2
  const midOffset = car.offset + (travel * Math.sin(midYaw)) / 2
  const along = (travel * Math.cos(midYaw)) / (1 - midOffset * road.curvature)
  // Yaw is stored relative to the track. Subtract the actual change of basis
  // so that zero steering keeps the same world heading, even across ±π.
  const relative = turn - wrapAngle(track.sample(car.s + along).heading - road.heading)
  const across = travel * Math.sin(car.yaw + relative / 2)
  const fraction = freeTravel(track, car, along, across, relative)
  if (fraction < 1) {
    car.speed = 0
    car.blocked = true
  }
  car.offset += across * fraction
  car.yaw = wrapAngle(car.yaw + relative * fraction)
  car.s += along * fraction
}

export function driveRival(track: Track, car: Driver, index: number, field: Driver[], dt: number, pace: number) {
  const road = roadAt(track, car)
  pedals(car, dt, safeSpeed(track, car, field, pace), road, pace)
  const bend = track.sample(car.s + 9).curvature
  const lane = index % 2 === 0 ? -2.5 : 2.5
  let line = lane + clamp(bend * 210, -3.3, 3.3)
  for (const other of field) {
    if (car === other) continue
    const distance = gap(track, other.s - car.s)
    if (distance < -4 || distance > 42 || Math.abs(line - other.offset) > CAR_WIDTH + 0.5) continue
    // Move off the racing line to pass or give a car alongside room.
    const direction = car.offset > other.offset ? 1 : -1
    line = clamp(other.offset + direction * 3, -5.7, 5.7)
  }
  const target = clamp((line - car.offset) * 0.055, -0.17, 0.17)
  car.yaw += (target - car.yaw) * (1 - Math.exp(-9 * dt))
  car.steer = signed(bend * 32 + car.yaw * 2)
  car.offset += car.speed * Math.sin(car.yaw) * dt
  car.s += (car.speed * Math.cos(car.yaw) * dt) / (1 - car.offset * road.curvature)
}

export function contact(track: Track, a: Driver, b: Driver): Contact | undefined {
  const ds = gap(track, b.s - a.s)
  const dx = b.offset - a.offset
  if (Math.abs(ds) >= CAR_LENGTH || Math.abs(dx) >= CAR_WIDTH) return
  const side = dx < 0 ? -1 : 1
  const s = a.s + ds / 2
  const offset = a.offset + dx / 2
  let closing: number
  if (Math.abs(ds) > 4.5 && Math.abs(dx) < 1.8) {
    const rear = ds > 0 ? a : b
    const front = ds > 0 ? b : a
    closing = Math.max(0, rear.speed - front.speed)
    rear.s -= CAR_LENGTH - Math.abs(ds)
    rear.speed = Math.min(rear.speed, front.speed * (1 - Math.min(0.03, closing * 0.006)))
    if (!front.blocked) front.speed = Math.min(TOP_SPEED, front.speed + Math.min(4, closing * 0.15))
  } else {
    const [left, right] = dx > 0 ? [a, b] : [b, a]
    closing = Math.max(0, left.speed * Math.sin(left.yaw) - right.speed * Math.sin(right.yaw))
    // Only the component normal to the sides creates an impulse. Cars
    // running parallel should not keep losing speed on every substep.
    const deflection = Math.min(0.085, closing * 0.012)
    left.yaw = wrapAngle(left.yaw - deflection)
    right.yaw = wrapAngle(right.yaw + deflection)
    left.speed = Math.max(0, left.speed - closing * 0.22)
    right.speed = Math.max(0, right.speed - closing * 0.22)
    const midpoint = clamp(
      (a.offset + b.offset) / 2,
      -clearance(track, left.s, -1, left.yaw) + CAR_WIDTH / 2,
      clearance(track, right.s, 1, right.yaw) - CAR_WIDTH / 2
    )
    left.offset = midpoint - CAR_WIDTH / 2
    right.offset = midpoint + CAR_WIDTH / 2
  }
  if (closing > 0.35) return { kind: 'car', s, offset, side, strength: Math.min(1, closing / 21) }
}

export function drivePlayer(track: Track, car: Driver, field: Driver[], input: Input, dt: number) {
  if (car.blocked) {
    car.braking = !input.auto && input.brake
    car.throttle = 0
    car.brakePressure = Number(car.braking)
    turnAwayFromWall(track, car, input.steer, dt)
  } else {
    const road = roadAt(track, car)
    const command = input.auto ? safeSpeed(track, car, field, 1) : input
    const brakeLoad = pedals(car, dt, command, road)
    steerPlayer(track, car, dt, input.steer, road, brakeLoad)
  }
}

export function wallImpact(track: Track, car: Driver, speed: number): Contact {
  const { s, offset, yaw } = car
  const side = offset < 0 ? -1 : 1
  const strength = Math.min(1, speed * (0.005 + Math.abs(Math.sin(yaw)) / 39))
  // Locate the corner that reached the wall. The rear touches first
  // when the car is already pointing inwards on a narrowing verge.
  const sin = Math.sin(yaw),
    cos = Math.cos(yaw)
  const along = (Math.sign(side * sin) * CAR_LENGTH * cos - side * Math.sign(cos) * CAR_WIDTH * sin) / 2
  const contactS = s + along / (1 - offset * track.sample(s).curvature)
  return { kind: 'wall', s: contactS, offset: side * wallAt(contactS, side, track), strength, side }
}

export function recoveryLane(track: Track, s: number, rivals: Driver[]) {
  return [0, -3, 3, -6, 6].find((lane) =>
    rivals.every(
      (other) => Math.abs(gap(track, other.s - s)) > CAR_LENGTH || Math.abs(other.offset - lane) > CAR_WIDTH
    )
  ) ?? 0
}

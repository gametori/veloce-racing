export type Point = { x: number; y: number }
type Measurement = { angle: number; points: Point[] }

export type CameraFrame = { image: ImageBitmap; time: number; singlePalm: boolean; neutral: number }
export type VisionMessage =
  | { type: 'ready' | 'failed' }
  | { type: 'sample'; measurement: Measurement | null; time: number }

// Track the palm, not fingertips that move when the grip opens or closes.
const PALM = [0, 5, 9, 13, 17]

function palmCenter(hand: Point[]) {
  let x = 0,
    y = 0
  for (const index of PALM) {
    const point = hand[index]
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return null
    x += point.x
    y += point.y
  }
  x = 1 - x / PALM.length
  y /= PALM.length
  return x >= 0 && x <= 1 && y >= 0 && y <= 1 ? { x, y } : null
}

function palmSize(hand: Point[], width: number, height: number) {
  const span = (a: Point, b: Point) => Math.hypot((a.x - b.x) * width, (a.y - b.y) * height)
  return Math.max(span(hand[5], hand[17]), span(hand[0], hand[9]))
}

// Match the nearest orientation to the driver's neutral. A palm points in one
// direction, but the line between two palms repeats every half-turn.
function nearNeutral(angle: number, neutral: number, period: number) {
  return angle + Math.round((neutral - angle) / period) * period
}

// The preview is mirrored. Its +Y axis points down, so clockwise is positive.
export function measureWheel(
  hands: Point[][],
  width: number,
  height: number,
  singlePalm = false,
  neutral = 0
): Measurement | null {
  if (hands.length !== (singlePalm ? 1 : 2) || width <= 0 || height <= 0) return null
  const a = palmCenter(hands[0])
  if (!a) return null
  const size = palmSize(hands[0], width, height)
  if (singlePalm) {
    const wrist = hands[0][0]
    const dx = (a.x - (1 - wrist.x)) * width
    const up = (wrist.y - a.y) * height
    const angle = nearNeutral((Math.atan2(dx, up) * 180) / Math.PI, neutral, 360)
    if (Math.abs(angle - neutral) > 115 || Math.hypot(dx, up) < Math.max(8, 0.25 * size)) return null
    return { angle, points: [a] }
  }

  const b = palmCenter(hands[1])
  if (!b) return null
  const [left, right] = a.x < b.x ? [a, b] : [b, a]
  const dx = (right.x - left.x) * width
  const dy = (right.y - left.y) * height
  const angle = nearNeutral((Math.atan2(dy, dx) * 180) / Math.PI, neutral, 180)
  // Compare spacing to observed hand size, independent of seating distance.
  const meanSize = (size + palmSize(hands[1], width, height)) / 2
  if (Math.hypot(dx, dy) < Math.max(8, meanSize * 0.7) || Math.abs(angle - neutral) > 70) return null
  return { angle, points: [left, right] }
}

export function wheelAngle(...args: Parameters<typeof measureWheel>) {
  return measureWheel(...args)?.angle ?? null
}

const STALE_MS = 350
const DEAD_ZONE = 2.5
const FULL_LOCK = 35
const HOLD_TOLERANCE = 4

export class WheelSignal {
  private last = -Infinity
  private received = -Infinity
  private center = 0
  private filtered = 0
  private candidate: number | null = null
  private hold?: { since: number; angle: number }
  private points: Point[] = []

  get neutral() {
    return this.center
  }

  update(angle: number | null, time: number, points: Point[] = []) {
    if (!Number.isFinite(time) || time <= this.received) return
    this.received = time
    if (angle === null || !Number.isFinite(angle)) {
      this.hold = undefined
      this.candidate = null
      return
    }
    const dt = time - this.last
    // A large discontinuity can be a spurious detection. Require confirmation
    // on a second frame, while letting ordinary motion through immediately.
    if (
      dt < STALE_MS &&
      Math.abs(angle - this.filtered) > 28 &&
      (this.candidate === null || Math.abs(angle - this.candidate) > 18)
    ) {
      this.candidate = angle
      this.hold = undefined
      return
    }
    this.candidate = null
    // Compare against the first raw angle so slow drifting cannot count as a hold.
    if (!this.hold || dt >= STALE_MS || Math.abs(angle - this.hold.angle) > HOLD_TOLERANCE) {
      this.hold = { since: time, angle }
    }
    this.points = points
    this.filtered += (angle - this.filtered) * (dt >= STALE_MS ? 1 : 1 - Math.exp(-dt / 46))
    this.last = time
  }

  calibrate(now: number) {
    if (!this.hold || now - this.last >= STALE_MS) return false
    this.center = this.filtered
    return true
  }

  read(now: number) {
    if (now - this.last >= STALE_MS) return { steer: 0, tracked: false, angle: 0, stableFor: 0, points: [] }
    const angle = this.filtered - this.center
    const magnitude = (Math.abs(angle) - DEAD_ZONE) / (FULL_LOCK - DEAD_ZONE)
    const steer = magnitude <= 0 ? 0 : Math.sign(angle) * Math.min(magnitude, 1)
    const stableFor = this.hold ? this.last - this.hold.since : 0
    return { steer, tracked: true, angle, stableFor, points: this.hold ? this.points : [] }
  }
}

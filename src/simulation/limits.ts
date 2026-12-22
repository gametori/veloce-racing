import { HALF_WIDTH, type Track } from './track'

export const SHOULDER_EDGE = HALF_WIDTH + 3.6

export type Surface = 'grass' | 'gravel' | 'asphalt'
type Limits = {
  left: number
  right: number
  leftSurface: Surface
  rightSurface: Surface
}
type Zone = { center: number; side: number; width: number; span: number; taper: number; surface: Surface }
const sections = new Map<Track, Zone[]>()

function layout(track: Track) {
  const cut = track.cut
  const zones: Zone[] = []
  for (const [i, start] of track.bends.entries()) {
    if (start === cut.start) continue
    const outside = -Math.sign(track.sample(start + 20).curvature)
    const gravel = i === 0 || i % 3 === 1
    zones.push({
      center: start + 89,
      side: outside,
      surface: gravel ? 'gravel' : 'grass',
      width: gravel ? 39 : 34,
      span: gravel ? 55 : 76,
      taper: 90,
    })
    zones.push({ center: start + 82, side: -outside, surface: 'grass', width: 19, span: 52, taper: 72 })
  }
  const center = (cut.start + cut.end) / 2
  zones.push({
    center,
    side: cut.side,
    surface: 'asphalt',
    width: 36,
    span: (cut.end - cut.start) * 0.33,
    taper: 82,
  })
  zones.push({ center, side: -cut.side, surface: 'grass', width: 27, span: 91, taper: 84 })
  sections.set(track, zones)
  return zones
}

// Heights and collision geometry both use the same smoothly tapered shoulders.
export function roadLimits(s: number, track: Track): Limits {
  const pos = ((s % track.length) + track.length) % track.length
  const out: Limits = { left: 13, right: 13, leftSurface: 'grass', rightSurface: 'grass' }
  const zones = sections.get(track) ?? layout(track)
  for (const zone of zones) {
    const beyond = Math.abs(pos - zone.center) - zone.span
    if (beyond >= zone.taper) continue
    const t = Math.min(1, 1 - beyond / zone.taper)
    const width = 13 + (zone.width - 13) * t * t * (3 - 2 * t)
    if (zone.side < 0 && width > out.left) {
      out.left = width
      out.leftSurface = zone.surface
    } else if (zone.side > 0 && width > out.right) {
      out.right = width
      out.rightSurface = zone.surface
    }
  }
  return out
}

export function wallAt(s: number, side: number, track: Track) {
  const limits = roadLimits(s, track)
  return side < 0 ? limits.left : limits.right
}

// The outboard tyres are about one metre from the centre of the car.
export function surfaceAt(s: number, offset: number, track: Track): Surface {
  if (Math.abs(offset) + 1 <= SHOULDER_EDGE) return 'asphalt'
  const limits = roadLimits(s, track)
  return offset < 0 ? limits.leftSurface : limits.rightSurface
}

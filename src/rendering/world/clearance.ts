import { roadLimits } from '../../simulation/limits'
import type { Track } from '../../simulation/track'

// Sample the complete lap, so decoration near adjacent turns cannot reach into
// a wider escape area on the far side. Padding handles gaps between samples.
export function corridor(track: Track) {
  const points = Array.from({ length: Math.ceil(track.length / 8) }, (_, i) => {
    const s = i * 8
    const { left, right } = roadLimits(s, track)
    return { ...track.sample(s), width: Math.max(left, right) }
  })
  function free(x: number, z: number, padding: number) {
    return points.every((p) => (p.x - x) ** 2 + (p.z - z) ** 2 > (p.width + padding + 2) ** 2)
  }
  function nearest(x: number, z: number) {
    let closest = points[0],
      distance = Infinity
    for (const point of points) {
      const d = (point.x - x) ** 2 + (point.z - z) ** 2
      if (d < distance) {
        distance = d
        closest = point
      }
    }
    return { base: closest.y, gap: Math.sqrt(distance) - closest.width }
  }
  return { nearest, free }
}

export function gantryPosition(track: Track, target: number) {
  for (let distance = 0; distance <= 340; distance += 10) {
    for (const direction of [-1, 1]) {
      const s = target + distance * direction
      const clear = [-22, -12, 0, 12, 22].every((offset) => {
        const edge = roadLimits(s + offset, track)
        return edge.left === 13 && edge.right === 13
      })
      if (clear && Math.abs(track.sample(s).curvature) < 0.004) return s
    }
  }
  return null
}

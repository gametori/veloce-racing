import type { Race } from '../simulation/race'

// Check local traffic only. Opponents on another part of a folded circuit cannot trigger a warning.
export function blindSpots({ player, rivals, track }: Race) {
  let left = false,
    right = false
  for (const rival of rivals) {
    if (rival.inactive) continue
    const gap = rival.s - player.s
    const relative = gap - Math.round(gap / track.length) * track.length
    const side = rival.offset - player.offset
    if (relative > 4.2 || relative < -10 || Math.abs(side) > 8) continue
    if (side < -1) left = true
    if (side > 1) right = true
  }
  return { left, right }
}

export class Sectors {
  private next = 1
  private s = 0
  private time = 0
  private lastGate = 0
  readonly history: number[] = []
  constructor(private length: number) {}

  sync(splits: readonly number[]) {
    if (splits.length <= this.history.length) return null
    this.history.push(...splits.slice(this.history.length))
    const current = splits.length - 1
    const time = splits[current]
    return { number: (current % 3) + 1, time, delta: current < 3 ? null : time - splits[current - 3] }
  }

  update(s: number, time: number, lapEndTime?: number) {
    const gate = (this.length * this.next) / 3
    let result = null
    if (s >= gate && s > this.s) {
      const crossing = lapEndTime ?? this.time + ((time - this.time) * (gate - this.s)) / (s - this.s)
      const sector = (this.next - 1) % 3
      const split = crossing - this.lastGate
      const prior = this.history[this.history.length - 3]
      result = { number: sector + 1, time: split, delta: prior === undefined ? null : split - prior }
      this.history.push(split)
      this.lastGate = crossing
      this.next++
    }
    this.s = s
    this.time = time
    return result
  }
}

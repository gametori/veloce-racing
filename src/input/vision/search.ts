import type { Point } from './wheel'

type Region = { x: number; y: number; size: number }

// Distant palms can be too small for the detector's fixed input. On misses,
// try overlapping crops, one per video frame, starting with the lower row.
export class PalmSearch {
  private step = 0
  private status: 'new' | 'matched' | 'retry' = 'new'

  region(width: number, height: number): Region | null {
    const column = (this.step % 5) - 1
    if (column < 0) return null
    const size = Math.min(width, height, Math.round(Math.max(width * 0.4, height * 0.64)))
    const x = Math.round(((width - size) * column) / 3)
    return { x, y: this.step < 5 ? height - size : 0, size }
  }

  record(count: number, required: number) {
    // Tracking may need a second frame to localize both hands after a crop change.
    if (count >= required) this.status = 'matched'
    else if (this.status === 'matched' || (this.status === 'new' && count > 0)) this.status = 'retry'
    else {
      this.step = (this.step + 1) % 10
      this.status = 'new'
    }
  }
}

// Region originates in the raw frame; landmarks are already mirrored.
export function projectPoint(point: Point, region: Region, width: number, height: number): Point {
  return {
    x: 1 - (region.x + (1 - point.x) * region.size) / width,
    y: (region.y + point.y * region.size) / height,
  }
}

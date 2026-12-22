export const HALF_WIDTH = 8

type Point = { x: number; y: number; z: number }
type Segment = [number, number, number, number, number, number, number]
export type TrackId = 'costa' | 'alpine' | 'dunes'
export type Track = {
  id: TrackId
  length: number
  sample: (s: number, offset?: number) => Point & { heading: number; pitch: number; curvature: number }
  bends: number[]
  cut: { start: number; end: number; side: -1 | 1 }
}

// Each cubic gives two horizontal control points and the next (x,z,height).
// The climb crests at the mountain hairpin. The paddock and coast are flat.
const costa: Segment[] = [
  [0, -96, 0, -194, 0, -290, 0],
  [0, -358, -56, -414, -124, -414, 4],
  [-246, -414, -268, -540, -390, -540, 12],
  [-500, -540, -620, -540, -730, -540, 19],
  [-796, -540, -850, -486, -850, -420, 22],
  [-850, -381, -819, -350, -780, -350, 21],
  [-686, -350, -594, -350, -500, -350, 13],
  [-453, -350, -415, -312, -415, -265, 12],
  [-415, -201, -466, -150, -530, -150, 9],
  [-606, -150, -647, -150, -684, -113, 11],
  [-717, -80, -751, -46, -784, -13, 15],
  [-827, 30, -827, 100, -784, 143, 18],
  [-686, 241, -590, 337, -492, 435, 8],
  [-448, 479, -372, 448, -372, 385, 6],
  [-372, 301, -372, 217, -372, 133, 11],
  [-372, 56, -256, 56, -256, 133, 12],
  [-256, 219, -256, 304, -256, 390, 7],
  [-256, 462, -198, 520, -126, 520, 3],
  [-56, 520, 0, 464, 0, 394, 0],
  [0, 262, 0, 131, 0, 0, 0],
]

// Two opposing switchbacks climb the ridge. The west side falls through an
// S before opening onto a diagonal run down to the final left-hander.
const alpine: Segment[] = [
  [0, -93, 0, -187, 0, -280, 0],
  [0, -324, -36, -360, -80, -360, 5],
  [-124, -360, -160, -324, -160, -280, 10],
  [-160, -151, -160, -22, -160, 107, 24],
  [-160, 158, -201, 199, -252, 199, 28],
  [-303, 199, -344, 158, -344, 107, 32],
  [-344, -50, -344, -208, -344, -365, 18],
  [-344, -472, -431, -559, -538, -559, 35],
  [-597, -559, -656, -559, -715, -559, 38],
  [-765, -559, -805, -519, -805, -469, 35],
  [-805, -414, -805, -359, -805, -304, 26],
  [-805, -256, -766, -217, -718, -217, 22],
  [-710, -217, -701, -217, -693, -217, 21],
  [-645, -217, -606, -178, -606, -130, 14],
  [-606, -80, -646, -40, -696, -40, 11],
  [-731, -40, -765, -40, -800, -40, 9],
  [-869, -40, -925, 16, -925, 85, 15],
  [-925, 133, -906, 178, -872, 212, 18],
  [-781, 303, -691, 393, -600, 484, 22],
  [-566, 518, -521, 537, -473, 537, 18],
  [-359, 537, -244, 537, -130, 537, 6],
  [-58, 537, 0, 479, 0, 407, 0],
  [0, 271, 0, 135, 0, 0, 0],
]

// A kilometre-long main straight and two flat-out runs linked by a high
// speed diagonal chicane, with tight braking zones at either end.
const dunes: Segment[] = [
  [0, -188, 0, -377, 0, -565, 0],
  [0, -620, -45, -665, -100, -665, 3],
  [-340, -665, -580, -665, -820, -665, 4],
  [-893, -665, -953, -605, -953, -532, 6],
  [-953, -462, -953, -392, -953, -322, 4],
  [-953, -256, -927, -192, -880, -145, 3],
  [-821, -86, -761, -26, -702, 33, 5],
  [-655, 80, -629, 144, -629, 210, 8],
  [-629, 223, -629, 235, -629, 248, 9],
  [-629, 292, -665, 328, -709, 328, 8],
  [-773, 328, -838, 328, -902, 328, 6],
  [-942, 328, -974, 360, -974, 400, 4],
  [-974, 427, -974, 453, -974, 480, 3],
  [-974, 566, -905, 635, -819, 635, 0],
  [-581, 635, -343, 635, -105, 635, 2],
  [-47, 635, 0, 588, 0, 530, 0],
  [0, 353, 0, 177, 0, 0, 0],
]

function cubic(a: number, b: number, c: number, d: number, t: number) {
  const u = 1 - t
  return u ** 3 * a + 3 * u * t * (u * b + t * c) + t ** 3 * d
}

type Chicane = { segment: number; lead: number; span: number; ramp: number; shift: number; side: -1 | 1 }

// On a straight, offset the racing surface in the direction opposite the
// shortcut. Quintic ramps meet the straight with zero slope and curvature.
function buildCenterline(route: Segment[], layout: Chicane) {
  const cut: Track['cut'] = { start: 0, end: 0, side: layout.side }
  const grid = { x: 0, y: 0, z: 0 }
  const points: Point[] = [grid]
  const starts: number[] = []
  let previous = grid
  let distance = 0
  for (const [index, [bx, bz, cx, cz, x, z, y]] of route.entries()) {
    starts.push(Math.round(distance))
    const start = previous
    for (let i = 1; i <= 256; i++) {
      const t = i / 256
      const p = {
        x: cubic(start.x, bx, cx, x, t),
        y: cubic(start.y, start.y, y, y, t),
        z: cubic(start.z, bz, cz, z, t),
      }
      let along = -1
      if (index === layout.segment) {
        const baseline = Math.hypot(x - start.x, z - start.z)
        along = Math.hypot(p.x - start.x, p.z - start.z) - layout.lead
        const f = Math.min(1, Math.max(0, Math.min(along, layout.span - along) / layout.ramp))
        const offset = layout.side * layout.shift * f ** 3 * (10 - 15 * f + 6 * f * f)
        p.x += (offset * (z - start.z)) / baseline
        p.z -= (offset * (x - start.x)) / baseline
      }
      const dx = p.x - previous.x
      const dy = p.y - previous.y
      const dz = p.z - previous.z
      const span = Math.hypot(dx, dy, dz)
      if (along >= 0 && !cut.start) cut.start = Math.round(distance + span - along)
      if (along >= layout.span && !cut.end) cut.end = Math.round(distance + span - along + layout.span)
      while (points.length <= distance + span) {
        const f = (points.length - distance) / span
        points.push({ x: previous.x + dx * f, y: previous.y + dy * f, z: previous.z + dz * f })
      }
      distance += span
      previous = p
    }
  }
  // Absorb sub-metre rounding in a flat straight to keep s=0 exact.
  points.length = Math.round(distance)
  for (let i = 1; i <= 380; i++) {
    const p = points[points.length - i]
    p.z = i + (distance - points.length) * Math.max(0, (i - 270) / 110)
  }
  return { points, starts, cut }
}

// Marker locations are curve-entry segment indices. Using arc lengths keeps
// the distance boards in sync when the control points are edited.
function createTrack(id: TrackId, route: Segment[], entries: number[], layout: Chicane): Track {
  const { points: path, starts, cut } = buildCenterline(route, layout)
  const length = path.length
  const wrap = (i: number) => ((i % length) + length) % length
  const frames = path.map((_, i) => {
    const a = path[wrap(i - 4)]
    const b = path[wrap(i + 4)]
    const heading = Math.atan2(b.x - a.x, a.z - b.z)
    const pitch = Math.atan2(b.y - a.y, Math.hypot(b.x - a.x, b.z - a.z))
    return { heading, pitch }
  })

  const angleDelta = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a))
  const curvature = frames.map((_, i) => angleDelta(frames[wrap(i - 3)].heading, frames[wrap(i + 3)].heading) / 6)

  /** Signed right offset in metres. Positive heading turns from -Z toward +X. */
  function sample(s: number, offset = 0) {
    const lower = Math.floor(s)
    const i = wrap(lower)
    const j = (i + 1) % length
    const f = s - lower
    const a = path[i]
    const b = path[j]
    const heading = frames[i].heading + f * angleDelta(frames[i].heading, frames[j].heading)
    return {
      x: a.x + (b.x - a.x) * f + Math.cos(heading) * offset,
      y: a.y + (b.y - a.y) * f,
      z: a.z + (b.z - a.z) * f + Math.sin(heading) * offset,
      heading,
      pitch: frames[i].pitch + (frames[j].pitch - frames[i].pitch) * f,
      curvature: curvature[i] + (curvature[j] - curvature[i]) * f,
    }
  }
  const bends = [...entries.map((index) => starts[index]), cut.start].sort((a, b) => a - b)
  return { id, length, sample, bends, cut }
}

export const tracks = [
  createTrack('costa', costa, [1, 4, 7, 11, 13, 15, 17], {
    segment: 3,
    lead: 60,
    span: 220,
    ramp: 90,
    shift: 18,
    side: 1,
  }),
  createTrack('alpine', alpine, [1, 4, 7, 9, 11, 13, 16, 19, 21], {
    segment: 6,
    lead: 126,
    span: 214,
    ramp: 86,
    shift: 17,
    side: -1,
  }),
  createTrack('dunes', dunes, [1, 3, 5, 7, 9, 11, 13, 15], {
    segment: 2,
    lead: 250,
    span: 238,
    ramp: 100,
    shift: 20,
    side: 1,
  }),
]

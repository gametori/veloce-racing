import { HALF_WIDTH, tracks } from '../src/simulation/track'
import { LENGTH, sample } from '../src/app/track'
import { roadLimits } from '../src/simulation/limits'
import { corridor, gantryPosition } from '../src/rendering/world/clearance'
import { relief } from '../src/rendering/world/terrain'
import test from 'node:test'
import assert from 'node:assert/strict'
import { ribbon, Random } from '../src/rendering/world/mesh'

const straight = (s: number, x: number) => ({ x, y: 0.25 * s, z: -s })

test('Road follows the same centreline, slope and width as the vehicle', () => {
  const mesh = ribbon(
    0,
    10,
    2,
    straight,
    [
      [-8, 0, 0],
      [8, 0, 1],
    ],
    5
  )
  const { position, normal, uv } = mesh.attributes
  assert.equal(position.count, 12)
  assert.equal(mesh.index?.count, 30)
  for (let i = 0; i < position.count; i++) {
    assert.equal(position.getX(i), i % 2 ? 8 : -8)
    assert.equal(position.getY(i), -position.getZ(i) * 0.25)
    assert.ok(normal.getY(i) > 0.96)
    assert.ok(normal.getZ(i) > 0.24)
    assert.equal(uv.getX(i), i % 2)
  }
  assert.equal(uv.getY(11), 2)
})

test('Closed circuits include a final joined row even for a fractional length', () => {
  const loop = (s: number, x: number) => ({
    x: (10 + x) * Math.sin(s),
    y: 1,
    z: (10 + x) * Math.cos(s),
  })
  const mesh = ribbon(
    0,
    Math.PI * 2,
    0.3,
    loop,
    [
      [-2, 0, 0],
      [0, 0.1, 0.3],
      [2, 0.15, 1],
    ],
    1
  )
  const { position } = mesh.attributes
  for (let i = 0; i < 3; i++) {
    const end = position.count - 3 + i
    assert.ok(Math.abs(position.getX(i) - position.getX(end)) < 1e-6)
    assert.equal(position.getY(i), position.getY(end))
    assert.equal(position.getZ(i), position.getZ(end))
  }
})

test('Prop placement is deterministic across restarts', () => {
  const a = new Random(33),
    b = new Random(33)
  for (let i = 0; i < 100; i++) {
    const value = a.next()
    assert.ok(value >= 0 && value < 1)
    assert.equal(value, b.next())
  }
})

test('The racing surface reaches the playable boundary at every sampled section of Costa Azzurra', () => {
  const road = ribbon(
    0,
    LENGTH,
    2,
    sample,
    [
      [-HALF_WIDTH, 0, 0],
      [HALF_WIDTH, 0, 1],
    ],
    16
  )
  const { position, normal } = road.attributes
  const rows = position.count / 2
  for (let row = 0; row < rows - 1; row++) {
    for (const edge of [0, 1]) {
      const i = 2 * row + edge
      const s = ((row + 0.5) * LENGTH) / (rows - 1)
      const p = sample(s, edge ? HALF_WIDTH : -HALF_WIDTH)
      const gap = Math.hypot(
        (position.getX(i) + position.getX(i + 2)) / 2 - p.x,
        (position.getY(i) + position.getY(i + 2)) / 2 - p.y,
        (position.getZ(i) + position.getZ(i + 2)) / 2 - p.z
      )
      assert.ok(gap < 0.03, `Road gap ${gap} m at ${s} m`)
      assert.ok(normal.getY(i) > 0.99)
    }
  }
})

test('Terrain remains below the runoffs and asphalt on all three courses', () => {
  for (const track of tracks) {
    const terrain = relief(track)
    let low = Infinity,
      high = -Infinity
    for (let s = 0; s < track.length; s += 2) {
      const { left, right } = roadLimits(s, track)
      for (const side of [-left, -10, 0, 10, right]) {
        const point = track.sample(s, side)
        const h = terrain.height(point.x, point.z)
        assert.ok(h < point.y - 0.1, `${track.id} scenery intersects track at ${s}m, offset ${side}`)
        low = Math.min(low, h)
        high = Math.max(high, h)
      }
    }
    assert.ok(high - low > 2)
  }
})

test('Overhead signs move clear of shortcut runoffs and the scenery exclusion extends to the wider walls', () => {
  for (const track of tracks) {
    const middle = (track.cut.start + track.cut.end) / 2
    const limits = roadLimits(middle, track)
    const offset = track.cut.side === 1 ? limits.right : -limits.left
    const p = track.sample(middle, offset)
    assert.equal(corridor(track).free(p.x, p.z, 1), false)
    const position = gantryPosition(track, middle)
    assert.ok(position !== null)
    assert.ok(position < track.cut.start || position > track.cut.end)
    assert.equal(roadLimits(position, track).left, 13)
    assert.equal(roadLimits(position, track).right, 13)
  }
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { tracks } from '../src/simulation/track'
import { roadLimits, surfaceAt } from '../src/simulation/limits'
import { Stewards } from '../src/simulation/stewards'

test('every map has different wide runoffs, paved inside cuts, safe hairpins and a continuous pit wall', () => {
  for (const track of tracks) {
    assert.equal(roadLimits(0, track).right, 13)
    assert.deepEqual(roadLimits(0, track), roadLimits(track.length, track))
    const max = { grass: 0, gravel: 0, asphalt: 0 }
    let previous = roadLimits(0, track)
    for (let s = 0; s < track.length; s++) {
      const widths = roadLimits(s, track)
      for (const side of ['left', 'right'] as const) {
        const width = widths[side]
        assert.ok(width >= 13 && width <= 42)
        assert.ok(Math.abs(width - previous[side]) < 0.66, track.id + ' sudden wall at ' + s)
        assert.ok(Math.abs(track.sample(s).curvature) * width < 0.8)
        const surface = widths[side === 'left' ? 'leftSurface' : 'rightSurface']
        max[surface] = Math.max(max[surface], width)
      }
      previous = widths
    }
    assert.ok(max.grass >= 30 && max.gravel >= 35 && max.asphalt >= 31)
  }
})

test('painted shoulders keep their grip until a tyre reaches the visible grass or gravel', () => {
  for (const track of tracks) {
    const s = track.bends[0] + 80
    for (const side of [-1, 1]) {
      assert.equal(surfaceAt(s, side * 10.5, track), 'asphalt')
      const bounds = roadLimits(s, track)
      const expected = side < 0 ? bounds.leftSurface : bounds.rightSurface
      assert.notEqual(expected, 'asphalt')
      assert.equal(surfaceAt(s, side * 11, track), expected)
    }
    assert.equal(surfaceAt((track.cut.start + track.cut.end) / 2, track.cut.side * 16, track), 'asphalt')
  }
})

test('time is assessed on rejoining, once per advantageous cut, never for an outside excursion, stopping or a kerb touch', () => {
  const judge = new Stewards()
  function run(offset: number, ds: number, blocked = false) {
    const player = { s: 0, offset: 0, speed: 40, blocked: false }
    judge.observe(player, 0.01)
    for (let n = 0; n < 100; n++) {
      Object.assign(player, { offset, s: player.s + ds, blocked })
      assert.equal(judge.observe(player, 0.01), 0)
    }
    player.offset = 0
    player.s += 0.4
    return judge.observe(player, 0.01)
  }
  assert.equal(run(17, 0.32), 0)
  assert.equal(run(8.65, 0.48), 0)
  assert.equal(run(17, 0.49, true), 0)
  assert.equal(run(17, 0.48), 3)
  assert.equal(judge.penalty, 3)
  judge.reset()
  assert.equal(judge.penalty, 3)
  assert.equal(run(-15, 0.48), 3)
})

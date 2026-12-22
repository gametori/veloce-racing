import assert from 'node:assert/strict'
import test from 'node:test'
import { tracks } from '../src/simulation/track'
import { wearMap, wearProfile } from '../src/rendering/world/wear'

test('Historical tyre wear approaches the first turn from the outside and crosses to its apex', () => {
  for (const track of tracks) {
    const entry = track.bends[0]
    const profile = wearProfile(track)
    assert.ok(profile(entry - 46).line > 1)
    assert.ok(profile(entry + 72).line < -2)
    assert.deepEqual(profile(0), profile(track.length))
  }
})

test('The worn surface has rough aggregate and smoother paired tyre streaks, in one bounded texture', () => {
  const track = tracks[0]
  const map = wearMap(track)
  const { data, width, height } = map.image
  assert.equal(data.length, width * height * 2)
  assert.ok(data.byteLength <= 8 * 1024 * 1024)
  assert.equal(map.channel, 1)
  const row = Math.floor(((track.bends[0] - 41) / track.length) * height)
  const sample = (x: number) => 2 * (row * width + Math.floor(((x + 8) * width) / 16))
  const lane = wearProfile(track)((track.length * row) / height).line
  for (const side of [-1, 1]) {
    const tyre = sample(lane + side * 0.8)
    const empty = sample(-4)
    assert.ok(data[tyre] < data[empty])
    assert.ok(data[tyre + 1] < data[empty + 1])
  }
})

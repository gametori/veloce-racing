import test from 'node:test'
import assert from 'node:assert/strict'
import { activeTrack, trackFor, sample, LENGTH } from '../src/app/track'
import { tracks, HALF_WIDTH } from '../src/simulation/track'

test('the grid is flat and points toward -Z, wrapping distances in both directions', () => {
  assert.equal(HALF_WIDTH, 8)
  for (const d of [-210, 0, 255]) {
    const p = sample(d, 2.5)
    assert.ok(Math.abs(p.x - 2.5) < 0.001)
    assert.ok(Math.abs(p.z + d) < 0.001)
    assert.equal(p.y, 0)
    assert.deepEqual(sample(d + 2 * LENGTH, 2.5), p)
    assert.deepEqual(sample(d - LENGTH, 2.5), p)
  }
})

test('a full lap has continuous direction, metre distances, signed bends and elevation', () => {
  let highest = 0
  let sharpestRight = 0
  let sharpestLeft = 0
  for (let s = 0; s < LENGTH; s++) {
    const a = sample(s)
    const b = sample(s + 1)
    assert.ok(Math.abs(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) - 1) < 0.01)
    assert.ok(Math.abs(Math.sin(b.heading - a.heading) - a.curvature) < 0.002)
    assert.ok(Math.abs(a.pitch) < 0.1 && Math.abs(a.curvature) < 0.023)
    const edge = sample(s, HALF_WIDTH)
    assert.ok(Math.abs(Math.hypot(edge.x - a.x, edge.z - a.z) - HALF_WIDTH) < 0.001)
    assert.ok(a.x >= -850.01 && a.x <= 0 && a.z >= -540.01 && a.z <= 520.01)
    highest = Math.max(highest, a.y)
    sharpestRight = Math.max(sharpestRight, a.curvature)
    sharpestLeft = Math.min(sharpestLeft, a.curvature)
  }
  assert.ok(highest >= 18 && highest <= 22)
  assert.ok(sharpestRight > 0.012 && sharpestLeft < -0.012)
})

test('URL selects a complete track, and legacy or unknown selections default to Costa', () => {
  assert.deepEqual(
    tracks.map((track) => track.id),
    ['costa', 'alpine', 'dunes']
  )
  assert.equal(activeTrack, tracks[0])
  assert.equal(trackFor(''), tracks[0])
  assert.equal(trackFor('?track=unknown'), tracks[0])
  assert.deepEqual(
    tracks.map((track) => track.length),
    [4572, 4837, 4714]
  )
  assert.equal(new Set(tracks.map((track) => track.length)).size, 3)
  for (const track of tracks) assert.equal(trackFor('?test&track=' + track.id), track)
})

test('each course closes smoothly and reserves the entire flat start grid and pit straight', () => {
  for (const track of tracks) {
    const { sample, length, id, bends } = track
    assert.ok(bends.length >= 4)
    for (const bend of bends) {
      assert.ok(bend >= 250 && bend < length - 380)
      assert.ok(Math.abs(sample(bend + 20).curvature) > 0.003, id + ' marker on a straight at ' + bend)
    }
    for (let s = -380; s <= 250; s++) {
      const p = sample(s)
      assert.ok(Math.abs(p.x) < 1e-6 && p.y === 0 && Math.abs(p.z + s) < 0.51)
      assert.deepEqual(p, sample(s + length))
    }
    let peak = 0
    let right = 0,
      left = 0
    for (let s = 0; s < length; s++) {
      const p = sample(s)
      const b = sample(s + 1)
      const message = id + ' at ' + s
      peak = Math.max(p.y, peak)
      right = Math.max(right, p.curvature)
      left = Math.min(left, p.curvature)
      assert.ok(p.x >= -1000 && p.x <= 0 && Math.abs(p.z) <= 700, message)
      assert.ok(Math.abs(Math.hypot(b.x - p.x, b.y - p.y, b.z - p.z) - 1) < 0.01, message)
      assert.ok(Math.abs(p.pitch) < 0.095, message)
      assert.ok(Math.abs(Math.sin(b.heading - p.heading) - p.curvature) < 0.002, message)
      if (id !== 'costa') assert.ok(Math.abs(p.curvature) <= 1 / 55, message)
    }
    assert.ok(right > 0.005 && left < -0.005)
    if (id === 'alpine') assert.ok(peak >= 30)
    if (id === 'dunes') assert.ok(peak <= 10 && bends[0] >= 500)
  }
})

test('separate sectors leave sufficient space for run-off, barriers, and scenery', () => {
  for (const { id, sample, length } of tracks) {
    const step = 5
    // Compare only sections at least 150 m apart along the closed route.
    const gap = 150 / step
    const points = Array.from({ length: Math.floor(length / step) }, (_, i) => sample(i * step))
    for (let i = 0; i < points.length; i++) {
      const end = Math.min(points.length - 1, i + points.length - gap)
      for (let j = i + gap; j <= end; j++) {
        const a = points[i],
          b = points[j]
        if ((a.x - b.x) ** 2 + (a.z - b.z) ** 2 <= 85 ** 2)
          assert.fail(id + ' near ' + i * step + ', ' + j * step)
      }
    }
  }
})

test('a straight trajectory can pass outside the chicane and rejoin the racing surface', () => {
  for (const { id, cut, sample, bends } of tracks) {
    assert.ok(bends.includes(cut.start))
    const a = sample(cut.start - 8),
      b = sample(cut.end + 8)
    assert.ok(Math.abs(a.heading - b.heading) < 0.001, id)
    assert.ok(cut.end - cut.start > 210 && cut.end - cut.start < 245, id)
    const nx = Math.cos(a.heading),
      nz = Math.sin(a.heading)
    const displacement = (s: number) => {
      const p = sample(s)
      return ((a.x - p.x) * nx + (a.z - p.z) * nz) * cut.side
    }
    assert.ok(Math.abs(displacement(cut.end)) < 0.1, id)
    assert.ok(displacement((cut.start + cut.end) / 2) >= 16.9, id)
    for (let s = cut.start; s < cut.end; s++) {
      assert.ok(Math.abs(sample(s).curvature) < 0.014, id)
      assert.ok(displacement(s) > -0.1 && displacement(s) <= 20.1, id)
    }
  }
})

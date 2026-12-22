import test from 'node:test'
import assert from 'node:assert/strict'
import { Mesh, Scene, type ShaderMaterial, type BufferGeometry } from 'three'
import { Race } from '../src/simulation/race'
import { activeTrack, LENGTH } from '../src/app/track'
import { tracks, HALF_WIDTH } from '../src/simulation/track'
import { cueAt, racingPath, targetAt } from '../src/simulation/guidance'
import { createLine } from '../src/rendering/line'

test('at the same speed the straight is green, the approach turns yellow, then the corner turns red', () => {
  const first = activeTrack.bends[0]
  const speed = 76
  assert.equal(cueAt(0, speed, activeTrack), 0)
  const warning = Array.from({ length: first }, (_, s) => cueAt(s, speed, activeTrack))
  const yellow = warning.findIndex((cue) => cue >= 0.45 && cue < 0.6)
  const red = warning.findIndex((cue) => cue === 1)
  assert.ok(yellow > 0 && red > yellow && red < first, 'a clear warning should precede the braking point')
  assert.equal(cueAt(first, speed, activeTrack), 1)
  assert.equal(cueAt(first, targetAt(first + 30, activeTrack) - 15, activeTrack), 0, 'braking clears the warning')
  assert.equal(cueAt(0, 89, activeTrack), 0, 'no warning at top speed on a long straight')
})

test('a red signal agrees with the HUD at the car, including when the preview crosses the lap seam', () => {
  const race = new Race()
  for (const speed of [0, 38, 55, 68, 82, 89]) {
    race.player.speed = speed
    for (let s = -210; s < LENGTH; s += 3.5) {
      race.player.s = s
      const cue = cueAt(s, speed, activeTrack)
      assert.ok(cue >= 0 && cue <= 1)
      assert.equal(cue === 1, race.brakeAdvice, `speed=${speed}, s=${s}`)
      assert.equal(cueAt(s + LENGTH, speed, activeTrack), cue)
    }
  }
})

test('the line sets up wide, clips the apex and opens out on exit on all three circuits', () => {
  for (const track of tracks) {
    const offset = racingPath(track)
    const first = track.bends[0]
    const exit = first + { costa: 195, alpine: 251, dunes: 157 }[track.id]
    assert.ok(offset(first - 45) > 1, track.id + ' entry')
    assert.ok(offset((first + exit) / 2) < -1, track.id + ' apex')
    assert.ok(offset(exit + 40) > 1, track.id + ' exit')
    for (let s = 0; s < track.length; s++) {
      assert.ok(Math.abs(offset(s)) < HALF_WIDTH - 2, track.id + ' wheel clearance')
      assert.ok(Math.abs(offset(s) - offset(s + 1)) < 0.23, track.id + ' smooth steering')
      assert.equal(offset(s - track.length), offset(s))
    }
  }
})

test('toggling the renderer hides the line without mutating the car or allocating more meshes', () => {
  const scene = new Scene()
  const draw = createLine(scene)
  const race = new Race()
  const original = structuredClone(race.player)
  const player = Object.freeze(race.player)
  for (const enabled of [false, true, true, false]) {
    draw(player, enabled)
    assert.equal(scene.children.length, 1)
    assert.equal(scene.children[0].visible, enabled)
  }
  assert.deepEqual(player, original)
})

test('the visible ribbon spans the finish and blends back to green on corner exit', () => {
  const scene = new Scene()
  const draw = createLine(scene)
  const player = new Race().player
  const mesh = scene.children[0] as Mesh<BufferGeometry, ShaderMaterial>
  const { drawRange, attributes, index } = mesh.geometry
  const { cue, uv, position } = attributes
  for (const s of [LENGTH - 17, LENGTH + 7, activeTrack.bends[0] + 75]) {
    player.s = s
    player.speed = 58
    draw(player, true)
    const start = index!.getX(drawRange.start)
    const last = index!.getX(drawRange.start + drawRange.count - 1)
    const carS = mesh.material.uniforms.carS.value
    assert.ok(uv.getY(start) < carS && uv.getY(last) >= carS + 240)
    for (let v = start; v <= last; v += 2) {
      const distance = uv.getY(v)
      const height = position.getY(v) - activeTrack.sample(distance).y
      assert.ok(height > 0.01 && height < 0.04)
      assert.equal(cue.getX(v) === 1, cueAt(distance, player.speed, activeTrack) === 1)
      if (v > start) assert.ok(cue.getX(v - 2) - cue.getX(v) < 0.4)
    }
  }
})

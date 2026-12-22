import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { drivetrain } from '../src/simulation/drivetrain'
import { Sound, finishWave, impactWave, roadSound, rivalSound } from '../src/audio/sound'
import { Race } from '../src/simulation/race'
import { LENGTH } from '../src/app/track'

test('On the grid the engine idles in first gear, and winds up at launch', () => {
  const idle = drivetrain(0)
  assert.equal(idle.gear, 1)
  assert.ok(idle.rpm > 0 && idle.rpm < 0.4)
  assert.deepEqual(drivetrain(-1), idle)
  assert.ok(drivetrain(12).rpm > idle.rpm)
})

test('A run to top speed uses all eight gears with a rev drop at every shift', () => {
  let prev = drivetrain(0)
  for (let i = 1; i <= 920; i++) {
    const current = drivetrain(i / 10)
    assert.ok(current.rpm > 0 && current.rpm <= 1)
    if (current.gear === prev.gear) {
      assert.ok(current.rpm >= prev.rpm)
    } else {
      assert.equal(current.gear, prev.gear + 1)
      assert.ok(prev.rpm > 0.96)
      assert.ok(current.rpm < prev.rpm - 0.05)
    }
    prev = current
  }
  assert.equal(drivetrain(89).gear, 8)
  assert.equal(prev.gear, 8)
})

test('Before user activation no audio device is required for menu or race updates', () => {
  const sound = new Sound()
  sound.setMuted(false)
  sound.tick(0, false, false, false)
  sound.beep(false)
  sound.tick(40, true, true, true)
  sound.finish()
  sound.setMuted(true)
})

test('an unavailable audio device does not prevent the start sequence', (t) => {
  const warn = t.mock.method(console, 'warn', () => {})
  const original = Object.getOwnPropertyDescriptor(globalThis, 'AudioContext')
  Object.defineProperty(globalThis, 'AudioContext', {
    configurable: true,
    value: class {
      constructor() {
        throw Error('unavailable')
      }
    },
  })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'AudioContext', original)
    else Reflect.deleteProperty(globalThis, 'AudioContext')
  })
  const sound = new Sound()
  sound.unlock()
  sound.tick(22, false, false, true)
  sound.beep(true)
  assert.equal(warn.mock.callCount(), 1)
})

test('impact sound can be requested before activation or while muted', () => {
  const sound = new Sound()
  sound.impact(1, 'wall')
  sound.setMuted(true)
  sound.impact(0.3, 'car')
})

test('wall strike rings longer than car contact; both signals decay and stay within audio headroom', () => {
  const rate = 48000
  const wall = impactWave('wall', rate)
  const car = impactWave('car', rate)
  assert.ok(wall.length > car.length)
  for (const wave of [car, wall]) {
    assert.ok(wave.every((v) => Math.abs(v) < 1))
    const energy = (range: Float32Array) => range.reduce((sum, v) => sum + v * v, 0)
    const attack = energy(wave.slice(0, 1800))
    assert.ok(attack > 10)
    assert.ok(energy(wave.slice(-1800)) < attack / 100)
  }
})

test('at identical speed driver input changes engine load and tyre scrub rises near the grip limit', () => {
  const race = new Race()
  race.player.speed = 45
  const drive = roadSound(race.player, true, false)
  const coast = roadSound(race.player, false, false)
  race.player.braking = true
  const braking = roadSound(race.player, true, false)
  assert.ok(drive.load > coast.load && coast.load > braking.load)
  assert.equal(drive.scrub, 0)
  race.player.steer = 0.8
  const loaded = roadSound(race.player, false, false)
  race.player.braking = false
  assert.ok(loaded.scrub > roadSound(race.player, false, false).scrub)
  assert.ok(roadSound(race.player, true, true).wind < drive.wind)
  race.player.speed = 0
  assert.equal(roadSound(race.player, true, false).scrub, 0)
})

test('rumble is audible on the side of the actual tyre contact only while moving', () => {
  const race = new Race()
  race.player.speed = 34
  assert.equal(roadSound(race.player, true, false).kerb, 0)
  for (const side of [-1, 1]) {
    race.player.offset = side * 7.8
    assert.equal(Math.sign(roadSound(race.player, true, false).kerb), side)
  }
  race.player.speed = 0
  assert.equal(roadSound(race.player, true, false).kerb, 0)
})

test('rivals crossing the lap seam pan to the correct side, pitch falls after passing, distant rivals fade', () => {
  const { player, rivals } = new Race()
  const other = rivals[0]
  player.speed = 48
  Object.assign(other, { speed: 68, s: LENGTH - 5, offset: -3 })
  const approaching = rivalSound(player, other, LENGTH)
  other.s = 5
  const passed = rivalSound(player, other, LENGTH)
  assert.ok(approaching.pitch > passed.pitch)
  assert.ok(passed.pan < 0 && passed.volume > 0)
  other.offset = 3
  assert.ok(rivalSound(player, other, LENGTH).pan > 0)
  other.s = 80
  assert.equal(rivalSound(player, other, LENGTH).volume, 0)
})

test('the finishing engine falls in pitch and leaves only faint irregular cooling ticks before silence', () => {
  const rate = 24000
  const wave = finishWave(rate, 0.92)
  const crossings = (start: number) => {
    const segment = wave.slice(rate * start, rate * (start + 0.15))
    return segment.filter((v, i) => v > 0 && segment[i - 1] <= 0).length
  }
  // Both windows end before the earliest metallic tick, which adds its own high frequencies.
  assert.ok(crossings(0.05) > crossings(0.48) * 1.5)
  assert.ok(wave.length > rate * 3 && wave.length <= rate * 5)
  const ticks: number[] = []
  let sounding = false
  for (let i = rate; i < wave.length; i += rate / 100) {
    const packet = wave.subarray(i, i + rate / 100)
    assert.ok(packet.every((v) => Math.abs(v) < 0.05))
    const active = packet.some((v) => Math.abs(v) > 0.001)
    if (active && !sounding) ticks.push(i / rate)
    sounding = active
  }
  assert.ok(ticks.length >= 4 && ticks.length <= 8)
  const gaps = ticks.slice(1).map((t, i) => t - ticks[i])
  assert.ok(Math.max(...gaps) > 2 * Math.min(...gaps))
  assert.ok(wave.slice(-rate / 8).every((v) => v === 0))
})

function fakeAudio(t: TestContext) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'AudioContext')
  const gains: number[] = []
  const pans: number[] = []
  const sources: { stopped: boolean }[] = []
  let oscillators = 0
  const node = { connect: (to: unknown) => to, start() {}, setPeriodicWave() {} }
  const param = {
    value: 0,
    setTargetAtTime(value: number) {
      assert.ok(Number.isFinite(value))
    },
  }
  class FakeAudio {
    currentTime = 0
    sampleRate = 24000
    async resume() {}
    createGain() {
      return { ...node, gain: { ...param } }
    }
    createBiquadFilter() {
      return { ...node, frequency: { ...param }, Q: { ...param } }
    }
    createPeriodicWave() {
      return {}
    }
    createOscillator() {
      oscillators++
      return { ...node, frequency: { ...param }, detune: { ...param } }
    }
    createStereoPanner() {
      return {
        ...node,
        pan: {
          setTargetAtTime(value: number) {
            pans.push(value)
          },
        },
      }
    }
    createBuffer(_channels: number, length: number) {
      return { getChannelData: () => new Float32Array(length) }
    }
    createBufferSource() {
      const source = {
        ...node,
        stopped: false,
        stop() {
          this.stopped = true
        },
        playbackRate: { ...param },
        connect(to: { gain?: { value: number } }) {
          if (to.gain) gains.push(to.gain.value)
          return to
        },
      }
      sources.push(source)
      return source
    }
  }
  Object.defineProperty(globalThis, 'AudioContext', { configurable: true, value: FakeAudio })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'AudioContext', original)
    else Reflect.deleteProperty(globalThis, 'AudioContext')
  })
  const sound = new Sound()
  sound.unlock()
  return { sound, gains, pans, sources, oscillators: () => oscillators }
}

test('finish plays once through the master and never leaks into the menu, a restart or an unmute', (t) => {
  const { sound, sources } = fakeAudio(t)
  sound.tick(68, false, false, true)
  sound.tick(0, false, false, false)
  const before = sources.length
  sound.finish()
  assert.equal(sources.length, before + 1)
  assert.equal(sources[before].stopped, false)
  sound.tick(0, false, false, false)
  assert.equal(sources[before].stopped, true)
  sound.finish()
  sound.tick(0, false, false, true)
  assert.equal(sources[before + 1].stopped, true)
  sound.finish()
  sound.setMuted(true)
  assert.equal(sources[before + 2].stopped, true)
  sound.finish()
  sound.setMuted(false)
  assert.equal(sources.length, before + 3)
})

test('the Web Audio graph reuses voices on restart, scales hits by strength and respects mute', (t) => {
  const { sound, gains, pans, oscillators } = fakeAudio(t)
  let voices = 0
  for (const side of [-1, 1]) {
    const race = new Race()
    Object.assign(race.player, { speed: 48, offset: side * 7.8 })
    Object.assign(race.rivals[0], { s: 0, offset: side * 5, speed: 60 })
    pans.length = 0
    sound.road(race, true, false)
    sound.tick(48, false, false, true)
    assert.equal(Math.sign(pans[0]), side)
    assert.equal(Math.sign(pans[1]), -side)
    if (voices) assert.equal(oscillators(), voices)
    voices = oscillators()
    sound.tick(0, false, false, false)
  }
  sound.impact(0.1, 'car')
  sound.impact(1, 'wall')
  sound.setMuted(true)
  sound.impact(1, 'wall')
  assert.equal(gains.length, 2)
  assert.ok(gains[0] > 0 && gains[1] > gains[0])
})

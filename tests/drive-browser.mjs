import { Race, LAPS } from '../src/simulation/race'
import { RaceClock, formatTime } from '../src/app/session'
import { activeTrack, sample } from '../src/app/track'
import { pilot } from './pilot'

if (navigator.mediaDevices) {
  navigator.mediaDevices.getUserMedia = async () => {
    throw Error('The keyboard race must not request camera access')
  }
}

// The shipped game keeps all its state private. Drive a separate copy of the
// simulation in lockstep and send only digital key transitions to the game.
const race = new Race('medium', activeTrack)
const clock = new RaceClock()
const pressed = new Set()
const used = new Set()
const nativeFrame = window.requestAnimationFrame.bind(window)
const pending = []
const { cut } = activeTrack
let frames = 0
let previous = 0
let trace

// Let menu/loading run normally. Once the grid opens, take one frame at a
// time so screenshot capture never changes the duration of a keypress.
window.requestAnimationFrame = (callback) => {
  if (document.body?.dataset.screen === 'race') return pending.push(callback)
  return nativeFrame((now) => {
    if (document.body?.dataset.screen === 'race') pending.push(callback)
    else callback(now)
  })
}

function key(code, down) {
  if (pressed.has(code) === down) return
  if (down) {
    pressed.add(code)
    used.add(code)
  } else pressed.delete(code)
  window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code, cancelable: true }))
}

function controls(shortcut) {
  // Leave the car on the grid briefly after green. Manual mode must not launch it.
  if (race.time < 0.29) return { gas: false, brake: false, steer: 0, auto: false }
  // Release the wheel before turn-in and stay on the gas through the paved runoff.
  if (shortcut && race.player.s >= cut.start - 32) {
    if (race.player.s >= cut.end || race.player.blocked) throw Error('Missed chicane shortcut')
    return { gas: true, brake: false, steer: 0, auto: false }
  }
  return pilot(race)
}

function advance(shortcut, now = (frames + 1) * 100) {
  if (!pending.length) throw Error(`Race stalled at ${race.time}s / ${race.player.s}m`)
  const input = controls(shortcut)
  key('ArrowUp', input.gas)
  key('ArrowDown', input.brake)
  key('ArrowLeft', input.steer < 0)
  key('ArrowRight', input.steer > 0)
  clock.advance(frames ? (now - previous) / 1000 : 0, true, (dt) => race.step(dt, input))
  previous = now
  frames++
  for (const callback of pending.splice(0)) callback(now)

  const speed = Number(document.getElementById('speed-num').textContent)
  const lap = Number(document.getElementById('lap').textContent)
  // Compare the shipped HUD, including unrounded engine and steering values,
  // at every input frame. Don't collect telemetry during the FPS benchmark.
  if (trace) {
    trace.push(
      [
        input.steer,
        input.gas,
        input.brake,
        speed,
        lap,
        document.getElementById('time').textContent,
        document.getElementById('pos').textContent,
        document.getElementById('rpm').style.transform,
        document.querySelector('#steering svg').style.transform,
      ].join('|')
    )
  }
  if (speed !== Math.round(race.player.speed * 3.6) || lap !== Math.min(LAPS, race.lapTimes.length + 1)) {
    throw Error(
      `HUD drift on frame ${frames}. Found lap ${lap} at ${speed} km/h, expected ${race.player.s}m at ${race.player.speed} m/s`
    )
  }
}

async function driveUntil(reached, shortcut = false) {
  while (!race.finished && !reached()) {
    if (frames >= 3600) throw Error(`Race stalled at ${race.time}s / ${race.player.s}m`)
    advance(shortcut)
    // Commit a batch to the compositor regularly, including during turns.
    if (frames % 4 === 0) await new Promise(nativeFrame)
  }
}

window.driver = {
  track: activeTrack.id,
  record() {
    trace = []
  },
  get ready() {
    return pending.length > 0
  },
  async benchmark() {
    const intervals = []
    const begin = await new Promise(nativeFrame)
    advance(false, begin)
    let start = 0
    // Advance once per native browser frame, including the 3s grid warm-up.
    while (!start || previous - start < 20000) {
      const now = await new Promise(nativeFrame)
      if (start) intervals.push(now - previous)
      else if (now - begin >= 3000) start = now
      advance(false, now)
      if (race.player.blocked) throw Error('Benchmark car stopped')
    }
    intervals.sort((a, b) => a - b)
    const gl = document.querySelector('#view').getContext('webgl2')
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    return {
      renderer: info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL),
      fps: Math.round((intervals.length * 10000) / (previous - start)) / 10,
      medianMs: intervals[Math.floor(intervals.length * 0.5)],
      p95Ms: intervals[Math.floor(intervals.length * 0.95)],
      metres: Math.round(race.player.s),
    }
  },
  cross: () => driveUntil(() => race.player.s > cut.start && race.player.offset * cut.side > 13, true),
  approach: () => driveUntil(() => race.player.s >= activeTrack.bends[0] - 143),
  rejoin: () => driveUntil(() => !race.player.offTrack, true),
  // Use the flying lap so grid traffic and a possible first-lap cut don't
  // obscure the guide. Stop one frame before applying the brake.
  beforeBrake: () =>
    driveUntil(() => race.player.s >= activeTrack.length && !race.player.braking && pilot(race).brake),
  async corner() {
    const turning = () => Math.abs(sample(race.player.s).curvature) > 0.006
    await driveUntil(turning)
    const entry = race.player.s
    await driveUntil(() => race.player.s >= entry + 24 && turning())
  },
  bend: (lap) =>
    driveUntil(
      () => race.player.s >= lap * activeTrack.length && Math.abs(sample(race.player.s).curvature) > 0.006
    ),
  async finish() {
    await driveUntil(() => race.finished)
    for (const code of pressed) key(code, false)
    return {
      frames,
      trace,
      keys: [...used].sort(),
      position: race.position,
      elapsed: race.raceElapsed,
      times: [...race.lapTimes, race.time].map(formatTime),
    }
  },
}

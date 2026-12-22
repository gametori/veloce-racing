import { drivetrain, TOP_GEAR_REDLINE } from '../simulation/drivetrain'
import type { Driver, Impact } from '../simulation/vehicle'
import type { Race } from '../simulation/race'
import { HALF_WIDTH } from '../simulation/track'

function gain(context: AudioContext, output: AudioNode, level = 0) {
  const node = context.createGain()
  node.gain.value = level
  node.connect(output)
  return node
}

type Kind = Impact['kind']
const unit = (v: number) => Math.max(0, Math.min(1, v))

// A short carbon snap over a falling chassis resonance. Barrier strikes add
// a longer, metallic scrape. Generate once per material, never during contact.
export function impactWave(kind: Kind, rate: number) {
  const wall = kind === 'wall'
  const samples = new Float32Array(Math.floor(rate * (wall ? 0.39 : 0.24)))
  let body = 0
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate
    const noise = Math.random() * 2 - 1
    body += (noise - body) * 0.15
    const phase = 2 * Math.PI * (55 * t + 1.9 * (1 - Math.exp(-54 * t)))
    const thud = (0.53 * Math.sin(phase) + body) * Math.exp(-23 * t)
    const crack = noise * 0.58 * Math.exp(-123 * t)
    const scrape = wall ? (0.19 * noise + 0.14 * Math.sin(9670 * t)) * Math.exp(-11 * t) : 0
    samples[i] = Math.tanh(thud + crack + scrape) * unit(t * 1000) * unit((samples.length - i) / 200)
  }
  return samples
}

// One short buffer keeps the falling revs and the cooling metal on the audio
// clock. Canceling the source also cancels every tick still to come.
export function finishWave(rate: number, rpm: number) {
  const samples = new Float32Array(Math.ceil(rate * 4.2))
  const tau = Math.PI * 2
  for (let i = 0; i < rate * 0.96; i++) {
    const t = i / rate
    const phase = tau * (24 * t + ((104 * rpm - 24) * (1 - Math.exp(-4 * t))) / 4)
    const envelope = unit(t / 0.008) * Math.exp(-5 * t) * unit((0.96 - t) / 0.18)
    samples[i] =
      envelope * (0.102 * Math.sin(6 * phase) + 0.066 * Math.sin(2 * phase) + 0.03 * Math.sin(3 * phase))
  }
  for (const onset of [0.68, 1.12, 1.41, 2.03, 2.85, 3.08, 3.86]) {
    const start = Math.round(rate * (onset + 0.05 * (Math.random() - 0.5)))
    const hz = 1530 + 670 * Math.random()
    const volume = 0.024 - 0.003 * onset
    for (let i = 0; i < rate * 0.14; i++) {
      const t = i / rate
      const phase = tau * hz * t
      const ring = Math.sin(phase) + 0.42 * Math.sin(phase * 1.67) + 0.17 * Math.sin(phase * 2.46)
      samples[start + i] += volume * ring * unit(t * 2000) * Math.exp(-53 * t)
    }
  }
  return samples
}

function kerbContact(car: Driver) {
  if (Math.abs(car.offset) < HALF_WIDTH - 2.3 || !car.speed) return 0
  const lateral = Math.cos(car.yaw) * 0.8
  const longitudinal = Math.sin(car.yaw) * 1.84
  // The raised part extends 1.24 m outside the painted edge.
  const tyre = (x: number) => unit((0.81 - Math.abs(Math.abs(x) - HALF_WIDTH - 0.62)) / 0.25)
  const front = car.offset + longitudinal,
    rear = car.offset - longitudinal
  const contact = Math.max(
    tyre(front + lateral),
    tyre(front - lateral),
    tyre(rear + lateral),
    tyre(rear - lateral)
  )
  return contact * unit(car.speed / 28) * Math.sign(car.offset)
}

export function roadSound(car: Driver, throttle: boolean, onboard: boolean) {
  const load = car.braking ? 0.38 : throttle ? 1 : 0.58
  const demand = Math.abs(car.steer) + (car.braking ? 0.24 : 0)
  const scrub = unit((demand - 0.65) / 0.35) * unit((car.speed - 8) / 20)
  return { load, scrub, kerb: kerbContact(car), wind: onboard ? 0.15 : 0.24, cutoff: onboard ? 0.77 : 1 }
}

export function rivalSound(car: Driver, rival: Driver, length: number) {
  const delta = rival.s - car.s
  const along = delta - length * Math.round(delta / length)
  const across = rival.offset - car.offset
  const distance = Math.hypot(along, across)
  const pan = (across * Math.cos(car.yaw) - along * Math.sin(car.yaw)) / Math.max(2, distance)
  const radial = ((rival.speed - car.speed) * along) / Math.max(1, distance)
  const pitch = 104 * drivetrain(rival.speed).rpm * (343 / (343 + radial))
  const volume = 0.105 * unit(1 - distance / 32) ** 2 * (rival.braking ? 0.55 : 1)
  return { pitch, volume, pan: 0.9 * pan }
}

function spatialTone(context: AudioContext, output: AudioNode, waveform?: PeriodicWave) {
  const panner = context.createStereoPanner()
  panner.connect(output)
  const volume = gain(context, panner)
  const source = context.createOscillator()
  if (waveform) source.setPeriodicWave(waveform)
  else source.type = 'triangle'
  source.connect(volume)
  source.start()
  return { pitch: source.frequency, volume: volume.gain, pan: panner.pan, audible: false }
}

function noise(context: AudioContext, output: AudioNode) {
  const buffer = context.createBuffer(2, context.sampleRate * 2, context.sampleRate)
  for (let channel = 0; channel < 2; channel++) {
    const samples = buffer.getChannelData(channel)
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  }
  const source = context.createBufferSource()
  source.buffer = buffer
  source.loop = true
  source.start()

  function band(hz: number, q: number) {
    const filter = context.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = hz
    filter.Q.value = q
    const volume = gain(context, output)
    source.connect(filter).connect(volume)
    return volume.gain
  }
  return { wind: band(570, 0.55), rubber: band(1380, 3.5), gravel: band(120, 0.85) }
}

function engine(context: AudioContext, output: AudioNode) {
  const volume = gain(context, output)
  const exhaust = context.createBiquadFilter()
  exhaust.type = 'lowpass'
  exhaust.Q.value = -3
  const motor = context.createOscillator()
  // One period spans two crank revolutions. Six firing pulses dominate
  // the rasp, with lower engine orders audible through the exhaust.
  const partials = Float32Array.of(
    0,
    0.21,
    0.62,
    0.3,
    0.23,
    0.09,
    0.83,
    0.09,
    0.13,
    0.19,
    0.08,
    0.04,
    0.38,
    0,
    0.06,
    0.05,
    0,
    0,
    0.18,
    0,
    0,
    0,
    0,
    0,
    0.09
  )
  const wave = context.createPeriodicWave(new Float32Array(partials.length), partials)
  motor.setPeriodicWave(wave)
  motor.connect(exhaust).connect(volume)
  motor.start()

  // A little cyclic variation keeps held revs from becoming a pure drone.
  const flutter = context.createOscillator()
  flutter.frequency.value = 16
  const depth = context.createGain()
  depth.gain.value = 7
  flutter.connect(depth).connect(motor.detune)
  flutter.start()
  return { pitch: motor.frequency, cutoff: exhaust.frequency, volume: volume.gain, wave }
}

function mono(context: AudioContext, samples: Float32Array) {
  const buffer = context.createBuffer(1, samples.length, context.sampleRate)
  buffer.getChannelData(0).set(samples)
  return buffer
}

function makeMixer(context: AudioContext) {
  const master = gain(context, context.destination)
  const driving = gain(context, master)
  const impact = (kind: Kind) => mono(context, impactWave(kind, context.sampleRate))
  return {
    context,
    master,
    driving,
    hits: { car: impact('car'), wall: impact('wall') },
    kerb: spatialTone(context, driving),
    rivals: [] as ReturnType<typeof spatialTone>[],
    ...engine(context, driving),
    ...noise(context, driving),
  }
}

export class Sound {
  private mix?: ReturnType<typeof makeMixer>
  private muted = false
  private lastGear = 0
  private shiftUntil = 0
  private rpm = 0.24
  private cooling?: AudioBufferSourceNode
  private roadMix = { load: 1, scrub: 0, kerb: 0, wind: 0.24, cutoff: 1 }

  unlock() {
    if (typeof AudioContext === 'undefined') return
    // A missing audio device should never prevent a race from starting.
    try {
      this.mix ??= makeMixer(new AudioContext())
      this.setMuted(this.muted)
      void this.mix.context.resume().catch((err) => console.warn('Audio resume failed', err))
    } catch (err) {
      console.warn('Audio unavailable', err)
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted
    if (muted) this.stopFinish()
    const mix = this.mix
    if (mix) mix.master.gain.setTargetAtTime(muted ? 0 : 0.6, mix.context.currentTime, 0.012)
  }

  road(race: Race, throttle: boolean, onboard: boolean) {
    const mix = this.mix
    if (!mix) return
    const now = mix.context.currentTime
    const car = race.player
    this.roadMix = roadSound(car, throttle, onboard)
    const { kerb } = this.roadMix
    // Raised ribs pass the contact patch at a speed-dependent rate.
    mix.kerb.pitch.setTargetAtTime(Math.max(35, (car.speed * 32) / 6), now, 0.02)
    mix.kerb.pan.setTargetAtTime(Math.sign(kerb) * 0.78, now, 0.018)
    mix.kerb.volume.setTargetAtTime(Math.abs(kerb) * 0.095, now, 0.014)
    // Slots are reused across restarts. Each has at most one oscillator.
    for (const [index, rival] of race.rivals.entries()) {
      const cue = rivalSound(car, rival, race.track.length)
      let voice = mix.rivals[index]
      if (rival.inactive || cue.volume === 0) {
        if (voice?.audible) {
          voice.volume.setTargetAtTime(0, now, 0.04)
          voice.audible = false
        }
        continue
      }
      if (!voice) mix.rivals[index] = voice = spatialTone(mix.context, mix.driving, mix.wave)
      if (!voice.audible) {
        voice.pitch.value = cue.pitch
        voice.audible = true
      }
      voice.volume.setTargetAtTime(cue.volume, now, 0.04)
      voice.pitch.setTargetAtTime(cue.pitch, now, 0.03)
      voice.pan.setTargetAtTime(cue.pan, now, 0.025)
    }
  }

  impact(strength: number, kind: Kind) {
    if (!this.mix || this.muted || !(strength > 0)) return
    const { context, hits, driving } = this.mix
    const source = context.createBufferSource()
    source.buffer = hits[kind]
    source.playbackRate.value = 1.17 - unit(strength) * 0.28
    source.connect(gain(context, driving, 0.78 * Math.sqrt(unit(strength))))
    source.start()
  }

  finish() {
    if (!this.mix || this.muted) return
    this.stopFinish()
    const { context, master } = this.mix
    const source = context.createBufferSource()
    source.buffer = mono(context, finishWave(context.sampleRate, this.rpm))
    source.connect(master)
    source.onended = () => {
      if (this.cooling === source) this.cooling = undefined
    }
    source.start()
    this.cooling = source
  }

  private stopFinish() {
    this.cooling?.stop()
    this.cooling = undefined
  }

  tick(speed: number, braking: boolean, looseGround: boolean, active: boolean) {
    if (this.cooling) this.stopFinish()
    const mix = this.mix
    if (!mix) return
    const now = mix.context.currentTime
    if (!active) {
      if (this.lastGear) mix.driving.gain.setTargetAtTime(0, now, 0.009)
      this.lastGear = this.shiftUntil = 0
      return
    }
    const { gear, rpm } = drivetrain(speed)
    this.rpm = rpm
    if (!this.lastGear) mix.driving.gain.setTargetAtTime(1, now, 0.02)
    else if (gear > this.lastGear) this.shiftUntil = now + 0.055
    this.lastGear = gear
    const load = now < this.shiftUntil ? 0.18 : braking ? 0.38 : this.roadMix.load
    const pace = Math.min(1, speed / TOP_GEAR_REDLINE)
    mix.pitch.setTargetAtTime(104 * rpm, now, 0.023)
    mix.cutoff.setTargetAtTime((540 + 2400 * load * rpm) * this.roadMix.cutoff, now, 0.025)
    mix.volume.setTargetAtTime((0.17 + 0.13 * rpm) * load, now, 0.012)
    mix.wind.setTargetAtTime(this.roadMix.wind * pace ** 2, now, 0.1)
    const scrub = looseGround ? 0 : this.roadMix.scrub * 0.36
    mix.rubber.setTargetAtTime((braking ? 0.32 : 0.055) * pace + scrub, now, 0.035)
    mix.gravel.setTargetAtTime(looseGround ? 0.64 * Math.min(1, speed / 18) : 0, now, 0.018)
  }

  beep(green: boolean) {
    this.stopFinish()
    if (!this.mix || this.muted) return
    const { context, master } = this.mix
    const now = context.currentTime
    const end = now + (green ? 0.38 : 0.16)
    const note = context.createOscillator()
    note.frequency.value = green ? 1046 : 523
    const envelope = gain(context, master)
    envelope.gain.setValueAtTime(0, now)
    envelope.gain.linearRampToValueAtTime(0.22, now + 0.008)
    envelope.gain.exponentialRampToValueAtTime(0.0001, end)
    note.connect(envelope)
    note.start(now)
    note.stop(end)
  }
}

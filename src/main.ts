import { controls, keyName } from './input/controls'
import { Options } from './ui/options'
import { Race } from './simulation/race'
import { surfaceAt } from './simulation/limits'
import { activeTrack } from './app/track'
import { type TrackId } from './simulation/track'
import { prepareCircuits } from './ui/circuits'
import { connect, ready } from './ui/calibration'
import { HandSteering } from './input/hands'
import { Hud, element, label } from './ui/hud'
import { RacingView } from './rendering/render'
import { RaceClock, Settings } from './app/session'
import { Sound } from './audio/sound'
import { Online } from './app/online'
import { Prediction } from './net/prediction'
import type { Lobby } from './net/protocol'

type Screen = 'menu' | 'tracks' | 'camera' | 'options' | 'race' | 'pause' | 'result' | 'multi'
const hand = new HandSteering(element<HTMLVideoElement>('preview'))
const hud = new Hud(new Settings(undefined, activeTrack.id))
const sound = new Sound()
const keys = new Set<string>()
const button = (id: string) => element<HTMLButtonElement>(id)
const select = (id: string) => element<HTMLSelectElement>(id)
let screen: Screen = 'menu'
let pauseOptions = false
let soundedImpact = 0
const options = new Options(() => {
  if (quality !== prefs.quality) {
    quality = prefs.quality
    view.setQuality(quality)
  }
  updateHints()
})
const prefs = options.prefs
let quality = prefs.quality
let race = new Race(prefs.difficulty, activeTrack)
let clock = new RaceClock()
let hands = true,
  auto = true,
  muted = false
let handAuto = true
let singlePalm = false
const singleByPedals = { auto: false, manual: true }
let rejoining = false
let previous = 0
let lastDraw = 0
let view: RacingView
let prediction: Prediction | undefined
let missingHand = 0
const online = new Online(
  {
    panel: () => show('multi'),
    menu: () => show('menu'),
    track: changeTrack,
    controls: configure,
    prepare: () => {
      rejoining = false
      prepareCamera(singleByPedals[auto ? 'auto' : 'manual'])
    },
    stopCamera: () => hand.stop(),
    unlock: () => sound.unlock(),
    begin: onlineGrid,
    record: (lap) => hud.record(lap),
    receive: (frame) => {
      prediction?.receive(frame, performance.now())
      view.traffic(online.room!, online.slot)
    },
    finished: (dnf) => {
      show('multi')
      if (!dnf) sound.finish()
    },
    message: (text) => hud.notify(text, race.time),
  },
  () => prefs.difficulty
)

function show(next: Screen) {
  options.cancel()
  screen = next
  document.body.dataset.screen = next
  keys.clear()
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  element('load').hidden = true
  element('menu').hidden = next !== 'menu'
  element('hud').hidden = next !== 'race'
  element('overlay').hidden = next === 'race' || next === 'menu'
  for (const name of ['camera', 'tracks', 'options', 'pause', 'result', 'multi'])
    element(name).hidden = next !== name
  if (next === 'multi' || next === 'menu') {
    if (prediction || next === 'menu') race = new Race(prefs.difficulty, activeTrack)
    prediction = undefined
    view.clearTraffic()
    rejoining = false
  }
  if (next !== 'race') sound.tick(0, false, false, false)
  if (next !== 'race' && next !== 'camera' && !(next === 'multi' && online.cameraReady)) hand.stop()
  previous = lastDraw = 0
}

function pair(a: string, b: string, first: boolean) {
  button(a).setAttribute('aria-pressed', String(first))
  button(b).setAttribute('aria-pressed', String(!first))
}

function configure(byHand: boolean, adaptive: boolean) {
  hands = byHand
  if (hands) handAuto = adaptive
  auto = hands && adaptive
  online.controls(hands, auto)
  button('auto-btn').disabled = !hands
  button('auto-btn').title = hands ? '코너와 앞차에 맞춰 가속·제동' : '손 인식 모드에서 사용할 수 있습니다.'
  hud.setPedals(auto)
  pair('hand-btn', 'key-btn', hands)
  pair('auto-btn', 'manual-btn', auto)
  updateHints()
}

function pedalHint() {
  return keyName(prefs.keys.gas) + ' 가속　' + keyName(prefs.keys.brake) + ' 제동'
}
function updateHints() {
  const steer = hands
    ? '한 손 또는 양손 조향'
    : keyName(prefs.keys.left) + ' ' + keyName(prefs.keys.right) + ' 조향'
  label('hint', steer + '　·　' + (auto ? '코너에서 자동 감속' : pedalHint()))
  hud.brakeKey = keyName(prefs.keys.brake)
}

function openOptions() {
  pauseOptions = screen === 'pause'
  options.open(pauseOptions)
  show('options')
}

function grid() {
  race = new Race(prefs.difficulty, activeTrack)
  soundedImpact = 0
  clock = new RaceClock()
  hud.reset(auto)
  online.hud()
  hud.update(race, 3, 0, true)
  show('race')
  sound.beep(false)
}

function onlineGrid(room: Lobby, slot: number, reconnect: boolean) {
  if (!reconnect) {
    race = new Race(room.difficulty, activeTrack)
    soundedImpact = 0
    clock = new RaceClock()
    hud.reset(auto)
    sound.beep(false)
  }
  prediction = new Prediction(race, slot)
  missingHand = 0
  online.hud()
  if (reconnect) return
  hud.update(race, 3, 0, true)
  show('race')
  if (document.hidden || (hands && !online.cameraReady)) pause()
}

function prepareCamera(single: boolean) {
  singlePalm = single
  singleByPedals[auto ? 'auto' : 'manual'] = single
  show('camera')
  pair('single-mode', 'pair-mode', single)
  label(
    'hand-help',
    single
      ? '한 손을 편하게 펴고 1.5초간 유지하세요. 손목을 기울여 조향합니다.' +
          (auto ? '' : ' 다른 손으로 ' + pedalHint())
      : '양손을 편한 높이와 각도로 1.5초간 유지하세요. 그 자세에서 핸들을 돌리듯 양손을 기울이면 됩니다.'
  )
  button('calibrate').disabled = true
  const lobby = online.room?.phase === 'lobby'
  button('calibrate').querySelector('span')!.textContent = lobby
    ? '이 자세로 준비'
    : rejoining
      ? '이 자세로 계속'
      : '이 자세로 출발'
  label('fallback', lobby ? '키보드로 준비' : rejoining ? '키보드로 계속하기' : '키보드로 출발')
  void connect(hand, single)
}

function start() {
  sound.unlock()
  rejoining = false
  if (hands) prepareCamera(singleByPedals[auto ? 'auto' : 'manual'])
  else grid()
}

function enterRace() {
  if (online.room?.phase === 'lobby') return online.confirm()
  if (!rejoining) return grid()
  rejoining = false
  missingHand = 0
  clock.lost = false
  show('race')
}

function calibrate() {
  if (screen === 'camera' && hand.calibrate()) enterRace()
}

function pause() {
  if (screen !== 'race') return
  online.brake()
  show('pause')
  pauseInfo()
}

function pauseInfo() {
  const racing = !!prediction
  element('pause').querySelector<HTMLButtonElement>('.restart')!.hidden = racing
  element('pause').querySelector<HTMLButtonElement>('.back')!.textContent = racing ? '방 나가기' : '메인 메뉴'
  button('switch-key').hidden = !hands
  label('pause-title', clock.lost ? '손 인식 일시 중단' : racing ? '레이스 진행 중' : '일시 정지')
  button('resume').querySelector('span')!.textContent = hands ? '카메라 연결 후 계속' : '계속하기'
  const steering = hands
    ? '재개할 때 손의 기준 자세를 다시 맞춥니다.'
    : keyName(prefs.keys.left) + ' ' + keyName(prefs.keys.right) + ' 조향　'
  const speed = auto ? '가속·제동은 자동입니다.' : pedalHint()
  label('pause-info', racing ? '다른 차는 계속 달리고 내 차에는 브레이크가 걸립니다.' : steering + ' ' + speed)
}

function resume() {
  sound.unlock()
  rejoining = true
  if (hands) prepareCamera(singlePalm)
  else enterRace()
}

function keyboard() {
  hand.stop()
  configure(false, false)
  if (screen === 'pause') rejoining = true
  enterRace()
}

function back() {
  if (screen === 'multi' || (screen === 'pause' && online.room)) return online.leave()
  if (screen === 'camera' && online.room?.phase === 'lobby') return online.cancelCalibration()
  if (screen === 'options' && pauseOptions) {
    show('pause')
    return pauseInfo()
  }
  if (screen === 'camera' && rejoining) {
    rejoining = false
    show('pause')
  } else show('menu')
}

function toggleMute() {
  muted = !muted
  sound.setMuted(muted)
  button('sound-btn')
    .querySelector('use')!
    .setAttribute('href', muted ? '#muted' : '#sound')
  button('sound-btn').setAttribute('aria-label', muted ? '소리 켜기' : '소리 끄기')
}

function fullscreen() {
  const action = document.fullscreenElement
    ? document.exitFullscreen()
    : document.documentElement.requestFullscreen()
  void action.catch(() => {
    button('full').title = '브라우저에서 전체 화면을 사용할 수 없습니다.'
  })
}

function drive(dt: number) {
  const state = hands ? hand.read() : null
  const tracked = state?.tracked ?? true
  const manual = controls(keys, prefs.keys)
  const input = { ...manual, steer: state?.steer ?? manual.steer, auto }
  const before = Math.ceil(clock.countdown)
  if (prediction) {
    const now = performance.now()
    missingHand = tracked ? 0 : missingHand + dt
    clock.lost = missingHand >= 0.48
    const command = tracked ? input : { brake: true, steer: 0, gas: false, auto: false }
    const seq = online.drive(command, now)
    prediction.advance(dt, command, seq, now)
    clock.countdown = prediction.countdown
    online.hud()
  } else clock.advance(dt, tracked, (step) => race.step(step, input))
  if (clock.lost) return pause()
  const after = Math.ceil(clock.countdown)
  if (after !== before && after >= 0) sound.beep(after === 0)
  const { speed, braking, s, offset, steer } = race.player
  if (race.impact && race.impact.id !== soundedImpact) {
    soundedImpact = race.impact.id
    sound.impact(race.impact.strength, race.impact.kind)
  }
  sound.road(race, race.player.throttle > 0.08, prefs.pov === 'onboard')
  sound.tick(speed, braking, surfaceAt(s, offset, activeTrack) !== 'asphalt', true)
  const sectors = prediction && (prediction.latest?.cars[prediction.slot].sectors ?? [])
  hud.update(race, clock.countdown, state?.angle ?? steer * 40, tracked, sectors)
  if (race.finished && !prediction) {
    hud.finish(race)
    show('result')
    sound.finish()
  }
}

function frame(now: number) {
  const dt = previous ? Math.max(0, (now - previous) / 1000) : 0
  previous = now
  if (screen === 'camera' && ready(hand, singlePalm, rejoining, online.room?.phase === 'lobby')) calibrate()
  else if (screen === 'race') drive(dt)
  if (!document.hidden && (screen !== 'menu' || now - lastDraw >= 32)) {
    const menu =
      screen === 'menu' ||
      screen === 'multi' ||
      screen === 'tracks' ||
      (screen === 'options' && !pauseOptions) ||
      (screen === 'camera' && !rejoining)
    view.draw(
      race,
      menu,
      prefs.pov === 'onboard',
      prefs.line,
      now / 1000,
      dt,
      screen !== 'race' && screen !== 'menu'
    )
    lastDraw = now
  }
  requestAnimationFrame(frame)
}

function shortcuts(e: KeyboardEvent) {
  if (e.ctrlKey || e.metaKey || e.altKey) return
  if (screen === 'options' && options.keydown(e)) return
  if (e.code !== 'Escape' && (e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement))
    return
  if (e.code.startsWith('Arrow') && screen === 'race') e.preventDefault()
  keys.add(e.code)
  if (e.repeat) return
  if (e.code === 'Escape') {
    if (screen === 'race') pause()
    else if (screen === 'pause') resume()
    else back()
  }
  if (e.code === 'KeyM') toggleMute()
  if (e.code === 'KeyF') fullscreen()
  if (screen === 'race' && e.code === 'KeyC') options.switchView()
  if (screen === 'race' && e.code === 'KeyL') {
    options.toggleLine()
    hud.notify(prefs.line ? '주행 라인 켜짐' : '주행 라인 꺼짐', race.time, 1.25)
  }
  if (screen === 'race' && e.code === 'KeyR' && clock.countdown <= 0) {
    if (prediction) online.recover()
    else race.recover()
    view.recover(race.player)
  }
  if (screen === 'race' && hands && e.code === 'Space') {
    e.preventDefault()
    hud.notify(
      hand.calibrate() ? '현재 자세를 직진 기준으로 설정했습니다' : '손이 보일 때 다시 시도하세요',
      race.time
    )
    return
  }
  if (e.target instanceof HTMLButtonElement) return
  if (e.code === 'Enter' || e.code === 'Space') {
    e.preventDefault()
    if (screen === 'menu') start()
    else if (screen === 'camera') calibrate()
    else if (screen === 'pause') resume()
  }
}

function listen() {
  button('hand-btn').onclick = () => configure(true, handAuto)
  button('key-btn').onclick = () => configure(false, false)
  button('auto-btn').onclick = () => configure(hands, true)
  button('manual-btn').onclick = () => configure(hands, false)
  button('track-picker').onclick = button('map-picker').onclick = () => show('tracks')
  select('camera-device').onchange = () => prepareCamera(singlePalm)
  button('settings').onclick = button('pause-settings').onclick = openOptions
  button('camera-btn').onclick = () => {
    options.switchView()
    button('camera-btn').blur()
  }
  button('sound-btn').onclick = toggleMute
  button('full').onclick = fullscreen
  button('start').onclick = start
  button('calibrate').onclick = calibrate
  button('single-mode').onclick = () => prepareCamera(true)
  button('pair-mode').onclick = () => prepareCamera(false)
  button('fallback').onclick = button('switch-key').onclick = keyboard
  button('pause-btn').onclick = pause
  button('resume').onclick = resume

  document.querySelectorAll<HTMLButtonElement>('.back').forEach((b) => {
    b.onclick = back
  })
  document.querySelectorAll<HTMLButtonElement>('.restart').forEach((b) => {
    b.onclick = start
  })
  window.addEventListener('keydown', shortcuts)
  window.addEventListener('keyup', (e) => keys.delete(e.code))
  window.addEventListener('blur', () => {
    keys.clear()
    pause()
  })
  window.addEventListener('pagehide', () => hand.stop())
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return
    online.hideCamera()
    pause()
    if (screen === 'camera') back()
  })
}

function changeTrack(id: TrackId) {
  if (id === activeTrack.id) return show('menu')
  // Each world has a dedicated WebGL lifetime, so switching tracks frees the previous environment.
  const destination = new URL(location.href)
  destination.searchParams.set('track', id)
  try {
    sessionStorage.setItem(
      'veloce:setup',
      JSON.stringify({
        hands,
        handAuto,
        singleByPedals,
        muted,
      })
    )
  } catch {
    /* The new page can still use default controls. */
  }
  location.replace(destination)
}

function restoreSetup() {
  try {
    const saved = JSON.parse(sessionStorage.getItem('veloce:setup') ?? 'null')
    if (saved) {
      if (saved.muted === true) toggleMute()
      handAuto = saved.handAuto !== false
      singleByPedals.auto = saved.singleByPedals?.auto === true
      singleByPedals.manual = saved.singleByPedals?.manual !== false
      configure(saved.hands !== false, handAuto)
      return
    }
  } catch {
    /* Ignore inaccessible or corrupt session preferences. */
  }
  configure(true, true)
}

function boot() {
  try {
    view = new RacingView(element<HTMLCanvasElement>('view'))
    view.setQuality(quality)
    prepareCircuits(changeTrack)
    restoreSetup()
    listen()
    show('menu')
    online.restore()
    requestAnimationFrame(frame)
  } catch (error) {
    console.error(error)
    label('load-text', '3D 화면을 시작할 수 없습니다. Chrome의 그래픽 가속을 켜고 새로고침해 주세요.')
  }
}
requestAnimationFrame(() => requestAnimationFrame(boot))

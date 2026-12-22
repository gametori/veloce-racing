import type { Difficulty } from '../simulation/race'
import type { TrackId } from '../simulation/track'
import type { Input } from '../simulation/vehicle'
import { RoomLink } from '../net/link'
import type { Lobby, Request, Snapshot } from '../net/protocol'
import { MultiplayerUI } from '../ui/multiplayer'
import { element } from '../ui/hud'
import { activeTrack } from './track'

const button = (id: string) => element<HTMLButtonElement>(id)
const field = (id: string) => element<HTMLInputElement>(id)
const key = 'veloce:room'
const brake = { gas: false, brake: true, steer: 0, auto: false }

type Ticket = { code: string; token: string; mode: string; switching: boolean }
type Actions = {
  panel: () => void
  menu: () => void
  track: (id: TrackId) => void
  controls: (hands: boolean, auto: boolean) => void
  prepare: () => void
  stopCamera: () => void
  unlock: () => void
  begin: (room: Lobby, slot: number, reconnect: boolean) => void
  receive: (frame: Snapshot) => void
  record: (lap: number) => void
  finished: (dnf: boolean) => void
  message: (text: string) => void
}

function invitation() {
  const raw = new URLSearchParams(location.hash.slice(1)).get('room')?.toUpperCase()
  return raw && /^[A-Z0-9]{6}$/.test(raw) ? raw : ''
}

function clearTicket() {
  try {
    sessionStorage.removeItem(key)
  } catch {
    /* Reconnection on the same page still works. */
  }
}

export class Online {
  room?: Lobby
  slot = -1
  latest?: Snapshot
  cameraReady = false
  private waiting = false
  private mode = element<HTMLSelectElement>('room-controls')
  private ui = new MultiplayerUI()
  private name = '드라이버' + Math.floor(Math.random() * 9000 + 1000)
  private token = ''
  private link = new RoomLink({
    receive: (message) => {
      switch (message.type) {
        case 'welcome':
          this.slot = message.slot
          this.token = message.token
          this.update(message.room, true)
          break
        case 'room':
          this.update(message.room, false)
          break
        case 'frame':
          this.frame(message)
          break
        case 'error':
          this.ui.busy(false)
          if (this.room?.phase === 'racing' && !this.waiting) this.actions.message(message.message)
          else this.ui.status(message.message)
          break
      }
    },
    offline: () => {
      this.ui.status('재연결 중…')
      this.ui.busy(true)
    },
    failed: (message) => {
      const code = this.room?.code ?? field('room-code').value
      this.reset()
      this.open(code)
      this.ui.status(message)
    },
  })

  constructor(
    private actions: Actions,
    private difficulty: () => Difficulty
  ) {
    button('online').onclick = () => this.open()
    button('create-room').onclick = () => this.join(true)
    button('join-room').onclick = () => this.join(false)
    button('leave-room').onclick = () => this.leave()
    button('copy-room').onclick = () => this.copy()
    button('start-room').onclick = () => this.command({ type: 'start' })
    button('rematch-room').onclick = () => this.command({ type: 'rematch' })
    button('ready-room').onclick = () => this.ready()
    this.mode.onchange = () => this.changeMode()
    field('room-code').oninput = () => {
      const input = field('room-code')
      input.value = input.value.toUpperCase().replace(/[^A-Z0-9]/g, '')
    }
    field('room-code').onkeydown = (e) => {
      if (e.key === 'Enter' && !e.isComposing) this.join(false)
    }
    window.addEventListener('pagehide', () => this.link.stop())
    window.addEventListener('pageshow', (e) => {
      if (e.persisted && this.room) location.reload()
    })
  }

  controls(hands: boolean, auto: boolean) {
    this.ui.controls(hands, auto)
    if (this.room) this.save()
  }

  private changeMode() {
    this.actions.controls(this.mode.value !== 'keyboard', this.mode.value === 'hands-auto')
  }

  private save() {
    if (!this.room) return false
    const ticket: Ticket = {
      code: this.room.code,
      token: this.token,
      mode: this.mode.value,
      switching: this.room.track !== activeTrack.id,
    }
    try {
      sessionStorage.setItem(key, JSON.stringify(ticket))
      return true
    } catch {
      return false
    }
  }

  restore() {
    const code = invitation()
    let ticket: Ticket | null = null
    try {
      ticket = JSON.parse(sessionStorage.getItem(key) ?? 'null')
    } catch {
      clearTicket()
    }
    const reload = performance
      .getEntriesByType('navigation')
      .some((e) => (e as PerformanceNavigationTiming).type === 'reload')
    if (ticket && (reload || ticket.switching) && (!code || code === ticket.code)) {
      this.mode.value = ticket.mode
      this.changeMode()
      // A fresh page needs explicit consent before opening another camera.
      this.open(ticket.code)
      this.ui.busy(true)
      this.ui.status('방에 다시 연결하고 있어요.')
      this.link.open({ type: 'resume', code: ticket.code, token: ticket.token })
    } else if (code) this.open(code)
  }

  private open(code = '') {
    const track = document.querySelector('#track-' + activeTrack.id + ' strong')?.textContent ?? activeTrack.id
    this.ui.entry(track, code, this.name)
    this.actions.panel()
  }

  private join(create: boolean) {
    const name = field('nickname').value.trim()
    const code = field('room-code').value.trim().toUpperCase()
    if (!name) return this.ui.status('닉네임을 입력하세요.')
    if (!create && !/^[A-Z0-9]{6}$/.test(code)) return this.ui.status('방 코드 6자리를 입력하세요.')
    this.name = name
    this.ui.busy(true)
    this.ui.status('연결 중…')
    this.link.open(
      create
        ? { type: 'create', name, track: activeTrack.id, difficulty: this.difficulty() }
        : { type: 'join', name, code }
    )
  }

  private async copy() {
    if (!this.room) return
    const url = new URL('/', location.href)
    url.searchParams.set('track', this.room.track)
    url.hash = 'room=' + this.room.code
    try {
      await navigator.clipboard.writeText(url.href)
      const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
      this.ui.status(local ? '링크 복사 완료 · 현재 주소는 이 기기에서만 열려요.' : '초대 링크를 복사했습니다.')
    } catch {
      this.ui.status('친구에게 방 코드 ' + this.room.code + '를 알려주세요.')
    }
  }

  private command(message: Request) {
    if (!this.link.send(message)) return this.ui.status('연결을 확인한 뒤 다시 시도하세요.')
    this.ui.status('')
    this.ui.busy(true)
  }

  private ready() {
    const me = this.room?.members.find((m) => m.slot === this.slot)
    if (!me) return
    this.actions.unlock()
    if (me.ready) {
      this.stopCamera()
      this.command({ type: 'ready', ready: false })
    } else if (this.mode.value !== 'keyboard') this.actions.prepare()
    else this.confirm()
  }

  confirm() {
    this.cameraReady = this.mode.value !== 'keyboard'
    this.actions.panel()
    this.command({ type: 'ready', ready: true })
  }

  private stopCamera() {
    this.cameraReady = false
    this.actions.stopCamera()
  }

  cancelCalibration() {
    this.stopCamera()
    this.actions.panel()
  }

  hideCamera() {
    if (this.room?.phase === 'lobby' && this.cameraReady) {
      this.stopCamera()
      this.link.send({ type: 'ready', ready: false })
    }
  }

  private update(room: Lobby, welcome: boolean) {
    const previous = this.room
    this.room = room
    const me = room.members.find((m) => m.slot === this.slot)
    if (me) this.name = me.name
    if (welcome) {
      if (invitation()) history.replaceState(null, '', location.pathname + location.search)
      const saved = this.save()
      if (room.track !== activeTrack.id) {
        if (!saved) {
          this.leave()
          this.open(room.code)
          this.ui.status('세션 저장을 허용하거나 같은 서킷을 선택하고 다시 참가하세요.')
          return
        }
        this.link.stop()
        this.actions.track(room.track)
        return
      }
    }
    this.ui.busy(false)
    this.ui.status('')
    if (room.phase === 'lobby') {
      this.latest = undefined
      this.waiting = false
      if (welcome || previous?.phase !== 'lobby') {
        this.stopCamera()
        this.actions.panel()
      }
      this.ui.lobby(room, this.slot)
      return
    }
    if (room.phase === 'results' || this.waiting) {
      this.stopCamera()
      this.actions.panel()
      this.ui.lobby(room, this.slot, this.latest)
      return
    }
    if (welcome || previous?.phase !== 'racing' || room.round !== previous.round) {
      this.latest = undefined
      this.actions.begin(room, this.slot, previous?.phase === 'racing')
    }
  }

  private frame(frame: Snapshot) {
    const room = this.room
    if (!room || frame.round !== room.round || room.phase === 'lobby') return
    const own = frame.cars[this.slot]
    // The final frame can switch screens before the next animation callback.
    if (own.bestLap !== null && own.bestLap !== this.latest?.cars[this.slot].bestLap) {
      this.actions.record(own.bestLap)
    }
    this.latest = frame
    if (room.phase === 'racing' && !this.waiting) {
      this.actions.receive(frame)
      if (own.finish === null && !own.dnf) return
      this.waiting = true
      this.stopCamera()
      this.actions.finished(own.dnf)
    } else if (room.phase !== 'results' && frame.tick % 30 !== 0) return
    this.ui.lobby(room, this.slot, frame)
  }

  drive(input: Input, now: number) {
    return this.link.drive(this.room!.round, input, now)
  }

  hud() {
    this.ui.hud(this.room ?? null, this.slot, this.link.ping, this.latest)
  }

  brake() {
    if (this.room?.phase === 'racing') this.drive(brake, performance.now())
  }

  recover() {
    if (this.room?.phase === 'racing') this.link.send({ type: 'recover', round: this.room.round })
  }

  private reset() {
    this.link.stop()
    clearTicket()
    this.stopCamera()
    this.room = this.latest = undefined
    this.token = ''
    this.slot = -1
    this.waiting = false
    this.hud()
    if (invitation()) history.replaceState(null, '', location.pathname + location.search)
  }

  leave() {
    this.link.send({ type: 'leave' })
    this.reset()
    this.actions.menu()
  }
}

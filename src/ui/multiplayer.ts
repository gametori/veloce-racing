import { formatTime } from '../app/session'
import { activeTrack } from '../app/track'
import { GRID_SIZE, type Lobby, type Member, type Snapshot } from '../net/protocol'
import { LAPS } from '../simulation/race'
import { element, label } from './hud'

const button = (id: string) => element<HTMLButtonElement>(id)
const input = (id: string) => element<HTMLInputElement>(id)

function driverRow(slot: number, name: string, me: boolean) {
  const row = document.createElement('li')
  row.dataset.slot = String(slot)
  row.classList.toggle('me', me)
  const rank = document.createElement('b')
  const driver = document.createElement('bdi')
  driver.className = 'driver-name'
  driver.textContent = name
  row.append(rank, driver)
  return { row, rank }
}

function badge(row: HTMLElement, text: string, state = '') {
  const item = document.createElement('span')
  item.className = state
  item.textContent = text
  row.append(item)
}

function roster(room: Lobby, slot: number, frame?: Snapshot) {
  const list = element('room-grid')
  list.replaceChildren()
  const standings = room.phase !== 'lobby'
  for (let i = 0; i < GRID_SIZE; i++) {
    const member = room.members.find((m) => m.slot === i)
    const car = standings ? frame?.cars[i] : undefined
    const { row, rank } = driverRow(i, member?.name ?? 'AI ' + (i + 1), slot === i)
    rank.textContent = car ? 'P' + car.position : String(i + 1).padStart(2, '0')
    if (slot === i) badge(row, '나')
    if (car) {
      row.style.order = String(car.position)
      if (car.penalty) badge(row, '+' + car.penalty + '초', 'penalized')
      const time = car.dnf ? '미완주' : car.finish === null ? '주행 중' : formatTime(car.finish)
      badge(row, time, 'room-time')
    } else if (member) {
      if (room.host === i) badge(row, '방장')
      const state = !member.connected ? '재연결 중' : member.ready ? '준비 완료' : '대기 중'
      badge(row, state, member.ready && member.connected ? 'ready' : '')
    } else {
      row.classList.add('ai')
      badge(row, '참가 가능')
    }
    list.append(row)
  }
}

function notice(room: Lobby, host: boolean) {
  if (room.phase === 'results') return host ? '최종 순위 · 페널티 포함' : '방장이 다시 대기실을 열 수 있어요.'
  if (room.phase === 'racing') return '다른 드라이버의 완주를 기다리고 있어요.'
  if (room.members.length < 2) return '친구를 초대하세요. 2명부터 출발할 수 있어요.'
  const ready = room.members.filter((m) => m.connected && m.ready).length
  if (!host && ready === room.members.length) return '방장이 출발 신호를 보낼 때까지 기다려 주세요.'
  return `${ready} / ${room.members.length}명 준비 완료 · 빈자리는 AI가 채워요.`
}

export class MultiplayerUI {
  private selector = element<HTMLSelectElement>('room-controls')
  private pending = false
  private ready = false
  private canStart = false
  private liveRoom?: Lobby
  private liveRows: Array<{ member: Member; row: HTMLElement; rank: HTMLElement }> = []

  controls(hands: boolean, auto: boolean) {
    this.selector.value = hands ? (auto ? 'hands-auto' : 'hands-manual') : 'keyboard'
  }

  private panel(title: string, track: string, summary: string, entry: boolean) {
    label('multi-title', title)
    label('room-summary', summary)
    label('room-track', track)
    element('room-entry').hidden = element('room-connect').hidden = !entry
    element('room-members').hidden = element('room-actions').hidden = entry
    label('leave-room', entry ? '돌아가기' : '방 나가기')
  }

  entry(trackName: string, code: string, name: string) {
    this.panel('친구와 달리기', trackName, '새 방 서킷 · 2–6명', true)
    element<HTMLImageElement>('room-photo').src = '/' + activeTrack.id + '.webp'
    input('nickname').value = name
    input('room-code').value = code
    element('room-control-label').hidden = false
    button('join-room').className = code ? 'primary' : 'secondary'
    button('create-room').className = code ? 'secondary' : 'primary'
    this.ready = this.canStart = false
    this.status('')
    this.busy(false)
  }

  lobby(room: Lobby, slot: number, frame?: Snapshot) {
    const host = room.host === slot
    const waiting = room.phase === 'lobby'
    const title = waiting ? '출발 대기실' : room.phase === 'racing' ? '진행 순위' : '레이스 결과'
    const track = document.querySelector('#track-' + room.track + ' strong')?.textContent ?? room.track
    this.panel(title, track, `${LAPS} LAPS · AI ${room.difficulty.toUpperCase()}`, false)
    const photo = element<HTMLImageElement>('room-photo')
    const path = '/' + room.track + '.webp'
    if (photo.getAttribute('src') !== path) photo.src = path
    label('room-id', room.code)
    label('room-notice', notice(room, host))
    roster(room, slot, frame)
    this.ready = room.members.some((m) => m.slot === slot && m.ready)
    this.canStart = room.members.length >= 2 && room.members.every((m) => m.connected && m.ready)
    element('invite-room').hidden = element('room-control-label').hidden = !waiting
    button('ready-room').hidden = !waiting
    button('ready-room').className = this.ready ? 'secondary' : 'primary'
    label('ready-room', this.ready ? '준비 취소' : '준비하기')
    button('start-room').hidden = !waiting || !host
    button('rematch-room').hidden = !host || room.phase !== 'results'
    this.busy(this.pending)
  }

  status(text: string) {
    label('multi-status', text)
  }

  busy(busy: boolean) {
    this.pending = busy
    input('nickname').disabled = input('room-code').disabled = busy
    for (const id of ['join-room', 'create-room', 'ready-room', 'rematch-room']) button(id).disabled = busy
    this.selector.disabled = busy || this.ready
    button('start-room').disabled = busy || !this.canStart
  }

  hud(room: Lobby | null, slot: number, pingMs: number, frame?: Snapshot) {
    const board = element('net-board')
    if (!room) {
      board.hidden = true
      this.liveRoom = undefined
      return
    }
    // Reuse the same rows during a race. CSS order follows authoritative positions.
    if (this.liveRoom !== room) {
      this.liveRoom = room
      this.liveRows = room.members.map((member) => ({
        member,
        ...driverRow(member.slot, member.name, member.slot === slot),
      }))
      element('net-order').replaceChildren(...this.liveRows.map(({ row }) => row))
      board.hidden = false
    }
    label('net-ping', pingMs < 0 ? '재연결 중' : Math.round(pingMs) + ' ms')
    board.classList.toggle('offline', pingMs < 0)
    for (const { member, row, rank } of this.liveRows) {
      const car = frame?.cars[member.slot]
      const order = String(car?.position ?? member.slot + 1)
      if (row.style.order !== order) row.style.order = order
      const position = !member.connected ? '…' : car?.dnf ? '–' : 'P' + order
      if (rank.textContent !== position) rank.textContent = position
    }
  }
}

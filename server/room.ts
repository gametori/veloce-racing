import { randomBytes } from 'node:crypto'
import { WebSocket } from 'ws'
import { Heat } from '../src/simulation/heat'
import type { Input } from '../src/simulation/vehicle'
import type { Track } from '../src/simulation/track'
import {
  GRID_SIZE,
  STEP,
  SNAPSHOT_HZ,
  type Lobby,
  type Request,
  type Reply,
  type Snapshot,
} from '../src/net/protocol'

const BRAKE: Input = { gas: false, brake: true, steer: 0, auto: false }
const GRACE_MS = 25_000
const STALE_MS = 350
const GRID_TICKS = Math.round(3 / STEP)
const SEND_EVERY = Math.round(1 / (SNAPSHOT_HZ * STEP))
type Channel = Pick<WebSocket, 'readyState' | 'bufferedAmount' | 'send' | 'terminate' | 'close'>

function deliver(socket: Channel, data: string, required = true) {
  if (socket.readyState !== WebSocket.OPEN) return
  if (socket.bufferedAmount > 128 * 1024) return socket.terminate()
  // Let the next pose replace an unsent one when the receiver is behind.
  if (required || socket.bufferedAmount < 8192) socket.send(data)
}

export function send(socket: Channel, message: Reply) {
  deliver(socket, JSON.stringify(message))
}

type Seat = {
  slot: number
  name: string
  ready: boolean
  socket?: Channel
  token: string
  expires: number
}

class Round {
  tick = 0
  private remainder = 0
  private controls: Input[] = Array(GRID_SIZE).fill(BRAKE)
  private deadlines: number[] = Array(GRID_SIZE).fill(0)
  private recoverAt: number[] = Array(GRID_SIZE).fill(0)
  private ack: number[] = Array(GRID_SIZE).fill(0)

  constructor(
    readonly heat: Heat,
    private lastTick: number
  ) {}

  input(slot: number, seq: number, input: Input, now: number) {
    if (seq <= this.ack[slot]) return
    this.ack[slot] = seq
    this.controls[slot] = input
    this.deadlines[slot] = now + STALE_MS
  }

  reset(slot: number) {
    this.ack[slot] = 0
    this.controls[slot] = BRAKE
  }

  recover(slot: number, now: number) {
    if (this.tick < GRID_TICKS || now < this.recoverAt[slot]) return
    this.heat.recover(slot)
    this.recoverAt[slot] = now + 1000
  }

  advance(now: number) {
    // Bound catch-up after a long event-loop stall. Never enqueue a burst of obsolete frames.
    const before = this.tick
    this.remainder += Math.min(200, now - this.lastTick)
    this.lastTick = now
    for (let i = 0; i < GRID_SIZE; i++) {
      if (now >= this.deadlines[i]) this.controls[i] = BRAKE
    }
    while (this.remainder >= STEP * 1000 && !this.heat.done) {
      this.remainder -= STEP * 1000
      this.tick++
      if (this.tick > GRID_TICKS) this.heat.step(this.controls)
    }
    return Math.floor(this.tick / SEND_EVERY) > Math.floor(before / SEND_EVERY)
  }

  frame(round: number): Snapshot {
    return {
      type: 'frame',
      round,
      tick: this.tick,
      countdown: Math.max(-1, (GRID_TICKS - this.tick) * STEP),
      elapsed: this.heat.elapsed,
      cars: this.heat.snapshot(),
      ack: this.ack,
    }
  }
}

export class Room {
  private seats: Seat[] = []
  private host = 0
  private round = 0
  private phase: Lobby['phase'] = 'lobby'
  private run?: Round

  constructor(
    readonly code: string,
    private track: Track,
    private difficulty: Lobby['difficulty']
  ) {}

  get empty() {
    return !this.seats.some((seat) => seat.token)
  }

  private lobby(): Lobby {
    return {
      code: this.code,
      track: this.track.id,
      difficulty: this.difficulty,
      phase: this.phase,
      host: this.host,
      round: this.round,
      members: this.seats.map(({ slot, name, ready, socket }) => ({ slot, name, ready, connected: !!socket })),
    }
  }

  private publish(except?: Channel) {
    if (!this.seats.some((seat) => seat.slot === this.host && seat.socket)) {
      this.host = this.seats.find((seat) => seat.socket)?.slot ?? this.host
    }
    const room = this.lobby()
    for (const { socket } of this.seats) {
      if (socket && socket !== except) send(socket, { type: 'room', room })
    }
    return room
  }

  enter(socket: Channel, name: string) {
    if (this.phase !== 'lobby') return '이미 시작한 레이스입니다.'
    if (this.seats.length >= GRID_SIZE) return '방이 가득 찼습니다.'
    name = name.trim().normalize()
    if (this.seats.some((seat) => seat.name.toLowerCase() === name.toLowerCase()))
      return '이미 사용 중인 닉네임입니다.'
    let slot = 0
    while (this.seats.some((seat) => seat.slot === slot)) slot++
    const seat = {
      name,
      slot,
      ready: false,
      expires: Infinity,
      socket,
      token: randomBytes(24).toString('base64url'),
    }
    this.seats.push(seat)
    this.seats.sort((a, b) => a.slot - b.slot)
    send(socket, { type: 'welcome', slot, token: seat.token, room: this.publish(socket) })
  }

  resume(socket: Channel, token: string, now: number) {
    const seat = this.seats.find((p) => p.token === token && p.expires > now)
    if (!seat) return '재접속 시간이 지났습니다. 방에 다시 참가하세요.'
    const previous = seat.socket
    seat.socket = socket
    seat.expires = Infinity
    seat.ready = false
    // A late close or queued command on the old socket cannot touch this seat.
    previous?.close(4001, 'Replaced')
    this.run?.reset(seat.slot)
    send(socket, { type: 'welcome', slot: seat.slot, token, room: this.publish(socket) })
    if (this.run) send(socket, this.run.frame(this.round))
  }

  private retire(seat: Seat) {
    seat.token = ''
    seat.expires = Infinity
    // Keep the names of retired drivers on the current round's leaderboard.
    if (this.run) this.run.heat.retire(seat.slot)
    else this.seats = this.seats.filter((entry) => entry !== seat)
  }

  disconnect(socket: Channel, now: number, leave: boolean) {
    const seat = this.seats.find((p) => p.socket === socket)
    if (!seat) return
    seat.socket = undefined
    seat.ready = false
    this.run?.reset(seat.slot)
    if (leave) this.retire(seat)
    else seat.expires = now + GRACE_MS
    this.publish()
  }

  handle(socket: Channel, request: Request, now: number) {
    const seat = this.seats.find((p) => p.socket === socket)
    if (!seat) return
    switch (request.type) {
      case 'ready':
        if (this.phase !== 'lobby' || request.ready === seat.ready) return
        seat.ready = request.ready
        this.publish()
        return
      case 'start':
        if (seat.slot !== this.host) return '방장만 시작할 수 있습니다.'
        if (this.phase !== 'lobby') return '이미 시작한 레이스입니다.'
        if (this.seats.length < 2) return '친구가 한 명 이상 필요합니다.'
        if (!this.seats.every((p) => p.socket && p.ready)) return '모든 드라이버가 준비해야 합니다.'
        this.round++
        this.phase = 'racing'
        this.run = new Round(
          new Heat(
            this.track,
            this.difficulty,
            this.seats.map((p) => p.slot)
          ),
          now
        )
        this.publish()
        this.sendFrame(true)
        return
      case 'rematch':
        if (seat.slot !== this.host || this.phase !== 'results') return '완주 후 방장이 다시 열 수 있습니다.'
        this.phase = 'lobby'
        this.run = undefined
        this.seats = this.seats.filter((p) => p.token)
        for (const player of this.seats) player.ready = false
        this.publish()
        return
      case 'input':
      case 'recover':
        if (this.phase !== 'racing' || request.round !== this.round) return
        if (request.type === 'input') this.run?.input(seat.slot, request.seq, request.input, now)
        else this.run?.recover(seat.slot, now)
        return
    }
  }

  private sendFrame(required: boolean) {
    const packet = JSON.stringify(this.run!.frame(this.round))
    for (const { socket } of this.seats) {
      if (socket) deliver(socket, packet, required)
    }
  }

  update(now: number) {
    let changed = false
    for (const seat of this.seats) {
      if (seat.expires > now) continue
      this.retire(seat)
      changed = true
    }
    if (this.empty) return
    if (this.run && this.phase === 'racing') {
      const due = this.run.advance(now)
      if (this.run.heat.done) {
        this.sendFrame(true)
        this.phase = 'results'
        changed = true
      } else if (due) this.sendFrame(false)
    }
    if (changed) this.publish()
  }
}

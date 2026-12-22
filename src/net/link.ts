import type { Input } from '../simulation/vehicle'
import { SOCKET_PATH, type Request, type Reply } from './protocol'

type Handshake = Extract<Request, { type: 'join' | 'create' | 'resume' }>
type Events = {
  receive: (reply: Exclude<Reply, { type: 'pong' }>) => void
  offline: () => void
  failed: (reason: string) => void
}

const BACKLOG = 8192
const unavailable = '멀티플레이 서버에 연결할 수 없습니다. 잠시 후 다시 시도하세요.'

export class RoomLink {
  private socket?: WebSocket
  private resume?: Extract<Request, { type: 'resume' }>
  private timer = 0
  private deadline = 0
  private lastInput?: Input
  private sentAt = -Infinity
  private seq = 0
  ping = -1
  online = false

  constructor(private events: Events) {}

  open(request: Handshake) {
    this.stop()
    if (request.type === 'resume') this.resume = request
    this.connect(request)
  }

  private connect(request: Handshake) {
    const url = new URL(SOCKET_PATH, location.href)
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    const socket = new WebSocket(url)
    this.socket = socket
    let lastReply = performance.now()
    const pulse = () => this.send({ type: 'ping', sent: performance.now() })
    this.timer = window.setInterval(() => {
      if (performance.now() - lastReply > 5000) {
        this.lost(socket)
      } else if (this.online) pulse()
    }, 1000)
    socket.onopen = () => {
      if (socket === this.socket) socket.send(JSON.stringify(request))
    }
    socket.onclose = (e) => {
      if (this.socket !== socket) return
      if (e.code === 4001) this.fail('다른 탭에서 이 자리에 연결했습니다.')
      else this.lost(socket)
    }
    socket.onmessage = ({ data }) => {
      if (socket !== this.socket) return
      const reply: Reply = JSON.parse(data)
      lastReply = performance.now()
      if (reply.type === 'pong') {
        this.ping = Math.max(0, Math.round(lastReply - reply.sent))
        return
      }
      if (reply.type === 'welcome') {
        this.online = true
        this.deadline = 0
        this.resume = { type: 'resume', code: reply.room.code, token: reply.token }
        this.seq = 0
        this.lastInput = undefined
        pulse()
      } else if (reply.type === 'error' && !this.online) {
        return this.fail(reply.message)
      }
      this.events.receive(reply)
    }
  }

  private lost(socket: WebSocket) {
    if (this.socket !== socket) return
    this.socket = undefined
    socket.close()
    clearInterval(this.timer)
    this.online = false
    this.ping = -1
    if (!this.resume) return this.fail(unavailable)
    this.deadline ||= performance.now() + 19500
    if (performance.now() >= this.deadline) return this.fail('재연결 시간이 지났습니다. 방 코드를 확인하세요.')
    this.events.offline()
    const ticket = this.resume
    this.timer = window.setTimeout(() => this.connect(ticket), 900)
  }

  private fail(message: string) {
    this.stop()
    this.events.failed(message)
  }

  stop() {
    clearInterval(this.timer)
    const socket = this.socket
    this.socket = this.resume = undefined
    this.online = false
    this.ping = -1
    this.deadline = 0
    socket?.close()
  }

  send(message: Request) {
    const socket = this.socket
    if (!this.online || !socket || socket.readyState !== WebSocket.OPEN || socket.bufferedAmount > BACKLOG)
      return false
    socket.send(JSON.stringify(message))
    return true
  }

  // Changes go out immediately. Repeat held controls so that the server can
  // distinguish a steady throttle from a stalled or hidden tab.
  drive(round: number, input: Input, now: number) {
    const prev = this.lastInput
    if (
      !prev ||
      prev.gas !== input.gas ||
      prev.brake !== input.brake ||
      prev.auto !== input.auto ||
      Math.abs(prev.steer - input.steer) > 0.01 ||
      now - this.sentAt >= 1000 / 30
    ) {
      if (this.send({ type: 'input', round, input, seq: this.seq + 1 })) {
        this.lastInput = input
        this.seq++
        this.sentAt = now
      }
    }
    return this.seq
  }
}

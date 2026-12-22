import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import test, { type TestContext } from 'node:test'
import { WebSocket } from 'ws'
import { Room } from '../server/room'
import { attachRooms } from '../server/rooms'
import type { Reply, Request } from '../src/net/protocol'
import { tracks } from '../src/simulation/track'

const host = { type: 'create', name: '방장', track: 'alpine', difficulty: 'medium' } as const
const gas = { steer: 0, gas: true, brake: false, auto: false }

// Buffer messages from real sockets so tests also cover broadcasts that arrive
// while another player is acting.
class Player {
  private inbox: Reply[] = []
  private notify?: () => void

  constructor(readonly socket: WebSocket) {
    socket.on('message', (packet) => {
      this.inbox.push(JSON.parse(packet.toString()))
      this.notify?.()
    })
  }

  send(message: Request) {
    this.socket.send(JSON.stringify(message))
  }

  async next<T extends Reply['type']>(
    type: T,
    matches: (value: Extract<Reply, { type: T }>) => boolean = () => true
  ) {
    const deadline = Date.now() + 6000
    for (;;) {
      while (this.inbox.length) {
        const item = this.inbox.shift()!
        if (item.type !== type) continue
        const value = item as Extract<Reply, { type: T }>
        if (matches(value)) return value
      }
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Timed out waiting for ' + type)), deadline - Date.now())
        this.notify = () => {
          clearTimeout(timer)
          resolve()
        }
      })
    }
  }
}

async function fixture(t: TestContext) {
  let clockAdjustment = 0
  const app = createServer()
  const shutdown = attachRooms(app, () => performance.now() + clockAdjustment)
  t.after(() => {
    shutdown()
    app.close()
  })
  app.listen(0, '127.0.0.1')
  await once(app, 'listening')
  const address = app.address()
  assert.ok(address && typeof address === 'object')
  const origin = 'http://127.0.0.1:' + address.port
  const url = origin.replace('http:', 'ws:') + '/ws'

  async function open() {
    const socket = new WebSocket(url, { origin })
    const player = new Player(socket)
    await once(socket, 'open')
    return player
  }

  const owner = await open()
  owner.send(host)
  const welcome = await owner.next('welcome')
  const join = async (name: string) => {
    const player = await open()
    player.send({ type: 'join', name, code: welcome.room.code })
    return player
  }

  return {
    url,
    owner,
    welcome,
    open,
    join,
    advance: (ms: number) => {
      clockAdjustment += ms
    },
  }
}

test('six seats, hidden credentials, isolated room codes and host-only controls', async (t) => {
  const { owner, welcome, open, join } = await fixture(t)
  assert.match(welcome.room.code, /^[A-Z0-9]{6}$/)
  assert.equal(welcome.slot, welcome.room.host)
  assert.equal(welcome.room.track, 'alpine')
  assert.equal(JSON.stringify(welcome.room).includes(welcome.token), false)
  owner.send({ type: 'start' })
  await owner.next('error')
  const second = await open()
  second.send(host)
  const other = await second.next('welcome')
  assert.notEqual(other.room.code, welcome.room.code)
  const players = [owner]
  for (let index = 1; index <= 5; index++) {
    const player = await join('드라이버 ' + index)
    const seat = await player.next('welcome')
    assert.equal(seat.slot, index)
    assert.equal(seat.room.members.length, index + 1)
    assert.notEqual(seat.token, welcome.token)
    assert.equal(JSON.stringify(seat).includes(welcome.token), false)
    players.push(player)
  }
  const extra = await join('extra')
  await extra.next('error')
  players[1].send({ type: 'start' })
  await players[1].next('error')
  for (const player of players) player.send({ type: 'ready', ready: true })
  await owner.next('room', ({ room }) => room.members.every((p) => p.ready))
  owner.send({ type: 'start' })
  const { room } = await owner.next('room', (reply) => reply.room.phase === 'racing')
  assert.equal(room.round, 1)
  const grids = await Promise.all(players.map((p) => p.next('frame')))
  for (const frame of grids) {
    assert.equal(frame.countdown, 3)
    assert.equal(frame.cars.length, 6)
    assert.deepEqual(frame, grids[0])
  }
  second.send({ type: 'ready', ready: true })
  const isolated = await second.next('room', ({ room }) => room.members[0].ready)
  assert.equal(isolated.room.members.length, 1)
})

test('socket replacement preserves the seat and old close cannot steal the host', async (t) => {
  const { owner, welcome, open, join, advance } = await fixture(t)
  const friend = await join('친구')
  await friend.next('welcome')
  const replacement = await open()
  const request = { type: 'resume', code: welcome.room.code, token: welcome.token } as const
  replacement.send({ ...request, token: 'x'.repeat(32) })
  await replacement.next('error')
  const close = once(owner.socket, 'close')
  replacement.send(request)
  const resumed = await replacement.next('welcome')
  assert.equal(resumed.slot, welcome.slot)
  assert.equal((await close)[0], 4001)
  replacement.send({ type: 'ready', ready: true })
  const update = await friend.next('room', ({ room }) => room.members[0].ready)
  assert.equal(update.room.host, welcome.slot)
  replacement.socket.terminate()
  const changed = await friend.next('room', ({ room }) => !room.members[0].connected)
  assert.equal(changed.room.host, 1)
  assert.equal(changed.room.members[0].ready, false)
  advance(25_100)
  await friend.next('room', ({ room }) => room.members.length === 1)
  const late = await open()
  late.send({ ...request, token: resumed.token })
  await late.next('error')
})

test('untrusted origins, malformed frames and invalid controls never enter the simulation', async (t) => {
  const { url, owner, open, join } = await fixture(t)
  const foreign = new WebSocket(url, { origin: 'https://other.invalid' })
  const [error] = await once(foreign, 'error')
  assert.match(error.message, /403/)
  const duplicate = await join(host.name)
  await duplicate.next('error')
  const pending = await open()
  pending.send({ ...host, name: '<test>' })
  await pending.next('error')
  pending.socket.send('{')
  await pending.next('error')
  owner.send({ type: 'input', round: 1, seq: 1, input: { ...gas, steer: 2 } })
  await owner.next('error')
  owner.send({ type: 'ping', sent: 44.25 })
  assert.equal((await owner.next('pong')).sent, 44.25)
})

test('authoritative drive, stale braking, sequence isolation, recovery and reconnect during race', async (t) => {
  const { owner, welcome, join, open } = await fixture(t)
  const friend = await join('guest')
  const credential = await friend.next('welcome')
  owner.send({ type: 'ready', ready: true })
  friend.send({ type: 'ready', ready: true })
  await owner.next('room', ({ room }) => room.members.every((m) => m.ready))
  owner.send({ type: 'start' })
  const { round } = await owner.next('frame', (frame) => frame.countdown <= 0)
  const input = { type: 'input', round, seq: 1, input: gas } as const
  friend.send(input)
  const moving = await owner.next('frame', (frame) => frame.cars[1].driver.speed > 0.4)
  assert.equal(moving.ack[1], 1)
  assert.equal(moving.cars[0].driver.speed, 0)
  friend.send({ ...input, seq: 99, round: round - 1 })
  friend.send({ ...input, seq: 1, input: { ...gas, steer: -1 } })
  const stopped = await owner.next('frame', (frame) => frame.cars[1].driver.speed === 0)
  assert.equal(stopped.cars[1].driver.braking, true)
  assert.equal(stopped.cars[1].driver.steer, 0)
  assert.equal(stopped.ack[1], 1)
  friend.send({ type: 'recover', round })
  const recovered = await owner.next('frame', (frame) => frame.cars[1].penalty === 3)
  friend.socket.terminate()
  await owner.next('room', ({ room }) => !room.members[1].connected)
  const again = await open()
  again.send({ type: 'resume', code: welcome.room.code, token: credential.token })
  assert.equal((await again.next('welcome')).room.phase, 'racing')
  const frame = await again.next('frame')
  assert.ok(frame.tick >= recovered.tick)
  assert.equal(frame.ack[1], 0)
  assert.equal(frame.cars[1].penalty, 3)
  again.send(input)
  await owner.next('frame', (value) => value.tick > frame.tick && value.ack[1] > 0)
  again.send({ type: 'leave' })
  await owner.next('frame', (value) => value.cars[1].dnf)
})

test('unread frames are dropped, results survive reconnect, and a rematch isolates late controls', () => {
  const room = new Room('TEST01', tracks[0], 'easy')
  const channel = () => {
    const messages: Reply[] = []
    return {
      readyState: WebSocket.OPEN,
      bufferedAmount: 0,
      send(packet: unknown) {
        messages.push(JSON.parse(String(packet)))
      },
      close() {},
      terminate() {},
      messages,
    }
  }
  const owner = channel()
  const guest = channel()
  room.enter(owner, '첫째')
  room.enter(guest, '둘째')
  const ticket = guest.messages[0]
  assert.equal(ticket.type, 'welcome')
  const ready = { type: 'ready', ready: true } as const
  room.handle(owner, ready, 0)
  room.handle(guest, ready, 0)
  room.handle(owner, { type: 'start' }, 0)
  const grid = guest.messages.length
  guest.bufferedAmount = 9000
  // Jump the room's monotonic clock in bounded steps to simulate a timed-out heat.
  for (let ms = 200; ms <= 604000; ms += 200) room.update(ms)
  assert.equal(guest.messages.length, grid + 2)
  const end = guest.messages[grid]
  assert.equal(end.type, 'frame')
  assert.equal(end.cars[1].dnf, true)
  const results = guest.messages[grid + 1]
  assert.equal(results.type, 'room')
  assert.equal(results.room.phase, 'results')
  room.disconnect(guest, 604001, false)
  const returned = channel()
  room.resume(returned, ticket.token, 604002)
  assert.deepEqual(returned.messages[1], end)
  room.handle(owner, { type: 'rematch' }, 604003)
  const lobby = returned.messages.at(-1)!
  assert.equal(lobby.type, 'room')
  assert.equal(lobby.room.phase, 'lobby')
  assert.ok(lobby.room.members.every((member) => !member.ready))
  room.handle(owner, ready, 604004)
  room.handle(returned, ready, 604004)
  room.handle(owner, { type: 'start' }, 604005)
  room.handle(owner, { type: 'input', round: 1, seq: 543, input: gas }, 604006)
  room.update(604060)
  const restarted = returned.messages.at(-1)!
  assert.equal(restarted.type, 'frame')
  assert.equal(restarted.round, 2)
  assert.equal(restarted.ack[0], 0)
  assert.equal(restarted.cars[1].dnf, false)
  room.disconnect(owner, 604061, true)
  room.disconnect(returned, 604061, true)
  assert.equal(room.empty, true)
})

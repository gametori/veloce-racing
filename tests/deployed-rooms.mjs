import assert from 'node:assert/strict'
import { on, once } from 'node:events'
import { WebSocket } from 'ws'

const { origin } = new URL(process.argv[2] ?? 'http://127.0.0.1:8080')
const url = origin.replace(/^http/, 'ws') + '/ws'
const signal = AbortSignal.timeout(15_000)
const clients = []

async function connect() {
  const socket = new WebSocket(url, { origin, handshakeTimeout: 5000 })
  clients.push(socket)
  await once(socket, 'open', { signal })
  const messages = on(socket, 'message', { signal, close: ['close'] })
  return {
    send: (packet) => socket.send(JSON.stringify(packet)),
    async wait(type, accept = () => true) {
      for (;;) {
        const { value, done } = await messages.next()
        assert.ok(!done, 'Connection closed while waiting for ' + type)
        const packet = JSON.parse(value[0].toString())
        if (packet.type === 'error') throw new Error(packet.message)
        if (packet.type === type && accept(packet)) return packet
      }
    },
  }
}

try {
  for (const path of ['/health', '/runtime/rooms.mjs', '/admin']) {
    const response = await fetch(origin + path, { signal, redirect: 'manual' })
    assert.equal(response.status, 404, path + ' must stay private')
  }

  const host = await connect()
  host.send({ type: 'create', name: 'Host', track: 'alpine', difficulty: 'medium' })
  const { room } = await host.wait('welcome')
  const friend = await connect()
  friend.send({ type: 'join', name: 'Guest', code: room.code })
  const { slot, room: joined } = await friend.wait('welcome')
  assert.equal(joined.code, room.code)
  assert.equal(joined.members.length, 2)
  for (const client of [host, friend]) client.send({ type: 'ready', ready: true })
  await host.wait('room', ({ room }) => room.members.length === 2 && room.members.every((m) => m.ready))
  host.send({ type: 'start' })

  const { round } = await host.wait('frame', (frame) => frame.countdown <= 0)
  friend.send({ type: 'input', round, seq: 1, input: { gas: true, brake: false, steer: 0, auto: false } })
  const moving = (frame) => frame.ack[slot] === 1 && frame.cars[slot].driver.speed > 0
  const [a, b] = await Promise.all([host.wait('frame', moving), friend.wait('frame', moving)])
  assert.equal(a.round, round)
  assert.equal(b.round, round)
  assert.equal(a.cars.length, 6)
  assert.equal(a.tick, b.tick)
  console.log('PASS Caddy private routes, room admission and synchronized driving')
} finally {
  for (const socket of clients) {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'leave' }))
    socket.close()
  }
}

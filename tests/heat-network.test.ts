import assert from 'node:assert/strict'
import { on, once } from 'node:events'
import { createServer } from 'node:http'
import test from 'node:test'
import { WebSocket } from 'ws'
import { attachRooms } from '../server/rooms'
import { SOCKET_PATH, type Reply, type Request } from '../src/net/protocol'
import { Race } from '../src/simulation/race'
import { tracks } from '../src/simulation/track'
import { pilot } from './pilot'

async function connect(origin: string) {
  const socket = new WebSocket(origin.replace('http:', 'ws:') + SOCKET_PATH, { origin })
  await once(socket, 'open')
  const packets = on(socket, 'message', { close: ['close'] })
  return {
    send(message: Request) {
      socket.send(JSON.stringify(message))
    },
    async next<T extends Reply['type']>(type: T) {
      const packet = await packets.next()
      assert.ok(!packet.done, 'socket closed before ' + type)
      const message: Reply = JSON.parse(packet.value[0].toString())
      if (message.type === 'error') assert.fail(message.message)
      assert.equal(message.type, type)
      return message as Extract<Reply, { type: T }>
    },
  }
}

test(
  'two sockets race two laps, agree on penalties and times, then start a clean rematch',
  {
    timeout: 15000,
  },
  async (t) => {
    // Advance the normal room scheduler under a virtual clock; transport is real TCP.
    t.mock.timers.enable({ apis: ['setInterval'] })
    let now = 0
    const server = createServer()
    const shutdown = attachRooms(server, () => now)
    t.after(() => {
      shutdown()
      server.close()
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    assert.ok(address && typeof address === 'object')
    const origin = 'http://127.0.0.1:' + address.port
    const players = await Promise.all([connect(origin), connect(origin)])
    const [host, guest] = players
    const track = tracks[0]
    host.send({ type: 'create', name: '선두', track: track.id, difficulty: 'easy' })
    const { room } = await host.next('welcome')
    guest.send({ type: 'join', code: room.code, name: '추격' })
    assert.equal((await guest.next('welcome')).slot, 1)
    assert.equal((await host.next('room')).room.members.length, 2)

    async function shared<T extends 'frame' | 'room'>(type: T) {
      const [first, second] = await Promise.all(players.map((player) => player.next(type)))
      assert.deepEqual(first, second)
      return first
    }

    async function start() {
      for (const player of players) {
        player.send({ type: 'ready', ready: true })
        await shared('room')
      }
      host.send({ type: 'start' })
      assert.equal((await shared('room')).room.phase, 'racing')
      return shared('frame')
    }

    let frame = await start()
    const views = players.map(() => new Race('easy', track))
    for (let seq = 1; seq <= 2500; seq++) {
      await Promise.all(
        players.map(async (player, slot) => {
          const view = views[slot]
          Object.assign(view.player, frame.cars[slot].driver)
          const input = pilot(view, slot === 1)
          if (slot === 1 && frame.elapsed < 4) Object.assign(input, { auto: false, brake: true })
          if (slot === 0 && view.player.s > track.cut.start - 32 && view.player.s < track.cut.end) {
            Object.assign(input, { gas: true, brake: false, steer: 0 })
          }
          player.send({ type: 'input', input, seq, round: frame.round })
          // Ordered pongs confirm both commands reached the server before the next 100 ms of driving.
          player.send({ type: 'ping', sent: seq })
          assert.equal((await player.next('pong')).sent, seq)
        })
      )
      now += 100
      t.mock.timers.tick(10)
      frame = await shared('frame')
      assert.deepEqual(frame.ack.slice(0, 2), [seq, seq])
      if (frame.cars.every((car) => car.finish !== null || car.dnf)) break
    }
    const [shortcut, clean] = frame.cars
    assert.equal(shortcut.cutPenalty, 3)
    assert.equal(shortcut.penalty, 3)
    assert.equal(clean.penalty, 0)
    assert.equal(clean.bestLap, Math.min(...clean.laps))
    assert.equal(shortcut.bestLap, shortcut.laps[1])
    for (const car of [shortcut, clean]) {
      assert.ok(car.finish && !car.dnf)
      assert.equal(car.laps.length, 2)
      assert.equal(car.sectors.length, 6)
      assert.ok(car.sectors.every((split) => split > 0))
      assert.ok(Math.abs(car.finish - car.sectors.reduce((sum, split) => sum + split, 0)) < 1e-8)
      assert.ok(Math.abs(car.finish - car.laps[0] - car.laps[1]) < 1e-8)
      const finish = car.finish
      const faster = frame.cars.filter((other) => other.finish !== null && other.finish < finish)
      assert.equal(car.position, faster.length + 1)
    }
    assert.equal((await shared('room')).room.phase, 'results')
    host.send({ type: 'rematch' })
    const lobby = await shared('room')
    assert.equal(lobby.room.code, room.code)
    assert.equal(lobby.room.phase, 'lobby')
    assert.ok(lobby.room.members.every((member) => member.connected && !member.ready))
    const next = await start()
    assert.equal(next.round, frame.round + 1)
    assert.equal(next.countdown, 3)
    assert.ok(next.ack.every((seq) => seq === 0))
    assert.ok(next.cars.every((car) => car.bestLap === null))
    assert.ok(next.cars.every((car) => !car.dnf && car.finish === null && !car.penalty && !car.laps.length))
  }
)

import { randomInt } from 'node:crypto'
import type { IncomingMessage, Server } from 'node:http'
import type { Duplex } from 'node:stream'
import { WebSocketServer, type WebSocket } from 'ws'
import { SOCKET_PATH, STEP } from '../src/net/protocol'
import { tracks } from '../src/simulation/track'
import { parseRequest } from './messages'
import { Room, send } from './room'

const MAX_ROOMS = 32
const MAX_SOCKETS = 256
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

function newCode() {
  return Array.from({ length: 6 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join('')
}

export function attachRooms(server: Server, now = () => performance.now()) {
  const rooms = new Map<string, Room>()
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 1024, perMessageDeflate: false })
  const alive = new Set<WebSocket>()
  let timer: NodeJS.Timeout | undefined

  function update() {
    const time = now()
    for (const [code, room] of rooms) {
      room.update(time)
      if (room.empty) rooms.delete(code)
    }
    if (rooms.size === 0) {
      clearInterval(timer)
      timer = undefined
    }
  }

  function connect(socket: WebSocket) {
    let room: Room | undefined
    let idleSince = now()
    let windowStart = idleSince
    let messages = 0
    let commands = 0
    const fail = (message: string) => send(socket, { type: 'error', message })
    const detach = (leave: boolean) => {
      idleSince = now()
      room?.disconnect(socket, idleSince, leave)
      if (room?.empty) rooms.delete(room.code)
      room = undefined
    }
    alive.add(socket)
    socket.on('pong', () => alive.add(socket))
    socket.on('error', () => socket.terminate())
    socket.on('close', () => {
      alive.delete(socket)
      detach(false)
    })
    socket.on('message', (data, binary) => {
      if (socket.readyState !== socket.OPEN) return
      const time = now()
      if (time - windowStart >= 1000) {
        windowStart = time
        messages = commands = 0
      }
      if (++messages > 240 || binary) return socket.close(1008, 'Invalid traffic')
      const request = parseRequest(data.toString())
      if (request?.type !== 'input' && ++commands > 20) return socket.close(1008, 'Command limit')
      if (!request) return fail('요청 형식이나 닉네임을 확인하세요.')
      if (request.type === 'ping') return send(socket, { type: 'pong', sent: request.sent })
      if (request.type === 'leave') return detach(true)

      if (request.type === 'create' || request.type === 'join' || request.type === 'resume') {
        if (room) return fail('이미 방에 참가했습니다.')
        let target
        if (request.type === 'create') {
          if (rooms.size >= MAX_ROOMS) return fail('서버에 빈 방이 없습니다.')
          let code = newCode()
          while (rooms.has(code)) code = newCode()
          const track = tracks.find((candidate) => candidate.id === request.track)!
          target = new Room(code, track, request.difficulty)
        } else target = rooms.get(request.code.toUpperCase())
        if (!target) return fail('방 코드를 확인하세요.')
        const error =
          request.type === 'resume'
            ? target.resume(socket, request.token, time)
            : target.enter(socket, request.name)
        if (error) return fail(error)
        room = target
        rooms.set(room.code, room)
        timer ??= setInterval(update, STEP * 1000).unref()
        return
      }
      if (!room) return fail('먼저 방에 참가하세요.')
      const error = room.handle(socket, request, time)
      if (error) fail(error)
    })

    // Idle sockets that never join a room should not occupy the whole server.
    const idle = setInterval(() => {
      if (!room && now() - idleSince > 30_000) socket.close(1000, 'Idle')
    }, 15_000).unref()
    socket.once('close', () => clearInterval(idle))
  }

  function upgrade(req: IncomingMessage, socket: Duplex, head: Buffer) {
    const { host, origin } = req.headers
    if (req.url !== SOCKET_PATH) return socket.end('HTTP/1.1 404 Not Found\r\n\r\n')
    if (!host || (origin !== 'http://' + host && origin !== 'https://' + host))
      return socket.end('HTTP/1.1 403 Forbidden\r\n\r\n')
    if (sockets.clients.size >= MAX_SOCKETS) return socket.end('HTTP/1.1 503 Service Unavailable\r\n\r\n')
    sockets.handleUpgrade(req, socket, head, connect)
  }
  server.on('upgrade', upgrade)

  const heartbeats = setInterval(() => {
    for (const socket of sockets.clients) {
      if (!alive.delete(socket)) socket.terminate()
      else socket.ping()
    }
  }, 10_000).unref()

  function shutdown() {
    clearInterval(timer)
    clearInterval(heartbeats)
    server.off('upgrade', upgrade)
    server.off('close', shutdown)
    for (const socket of sockets.clients) socket.terminate()
    sockets.close()
    rooms.clear()
  }
  server.once('close', shutdown)
  return shutdown
}

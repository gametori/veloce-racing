import type { Request } from '../src/net/protocol'
import { tracks } from '../src/simulation/track'

const difficulties = new Set(['easy', 'medium', 'hard'])

function validName(name: unknown) {
  return (
    typeof name === 'string' &&
    name.trim().length > 0 &&
    name.length <= 16 &&
    !/[\p{C}<>\u2028\u2029]/u.test(name)
  )
}

function validCode(code: unknown) {
  return typeof code === 'string' && /^[A-Z0-9]{6}$/i.test(code)
}

// Accept only control values. Positions, elapsed times and seats come from the server.
export function parseRequest(raw: string): Request | undefined {
  let packet
  try {
    packet = JSON.parse(raw)
  } catch {
    return
  }
  switch (packet?.type) {
    case 'ping':
      if (Number.isFinite(packet.sent)) return { type: 'ping', sent: packet.sent }
      break
    case 'create':
      if (
        validName(packet.name) &&
        tracks.some((t) => t.id === packet.track) &&
        difficulties.has(packet.difficulty)
      )
        return packet
      break
    case 'join':
      if (validName(packet.name) && validCode(packet.code)) return packet
      break
    case 'resume':
      if (validCode(packet.code) && typeof packet.token === 'string' && packet.token.length === 32) return packet
      break
    case 'ready':
      if (typeof packet.ready === 'boolean') return packet
      break
    case 'start':
    case 'leave':
    case 'rematch':
      return packet
    case 'recover':
      if (Number.isSafeInteger(packet.round)) return packet
      break
    case 'input': {
      const input = packet.input
      if (
        Number.isSafeInteger(packet.round) &&
        Number.isSafeInteger(packet.seq) &&
        packet.seq > 0 &&
        Number.isFinite(input?.steer) &&
        Math.abs(input.steer) <= 1 &&
        typeof input.gas === 'boolean' &&
        typeof input.brake === 'boolean' &&
        typeof input.auto === 'boolean'
      )
        return packet
      break
    }
  }
}

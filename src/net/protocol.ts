import type { Difficulty } from '../simulation/race'
import type { TrackId } from '../simulation/track'
import type { Input } from '../simulation/vehicle'
import type { CarState } from '../simulation/heat'

export const SOCKET_PATH = '/ws'
export const GRID_SIZE = 6
export const STEP = 1 / 120
export const SNAPSHOT_HZ = 20

export type Member = { slot: number; name: string; ready: boolean; connected: boolean }
export type Lobby = {
  code: string
  track: TrackId
  difficulty: Difficulty
  host: number
  phase: 'lobby' | 'racing' | 'results'
  round: number
  members: Member[]
}
export type Request =
  | { type: 'create'; name: string; track: TrackId; difficulty: Difficulty }
  | { type: 'join'; name: string; code: string }
  | { type: 'resume'; code: string; token: string }
  | { type: 'ready'; ready: boolean }
  | { type: 'start' | 'leave' | 'rematch' }
  | { type: 'ping'; sent: number }
  | { type: 'input'; round: number; seq: number; input: Input }
  | { type: 'recover'; round: number }

export type Snapshot = {
  type: 'frame'
  round: number
  tick: number
  countdown: number
  elapsed: number
  cars: CarState[]
  ack: number[]
}
export type Reply =
  | { type: 'welcome'; slot: number; token: string; room: Lobby }
  | { type: 'room'; room: Lobby }
  | { type: 'error'; message: string }
  | { type: 'pong'; sent: number }
  | Snapshot

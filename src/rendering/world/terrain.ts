import { corridor } from './clearance'
import * as THREE from 'three'
import type { Track } from '../../simulation/track'
import { Random, paint } from './mesh'

function sand(x: number, z: number, d: number) {
  const line = 0.037 * x + 0.023 * z + 1.4 * Math.cos(z * 0.018) + 0.69 * Math.sin(x * 0.024)
  const drift = 0.5 + 0.5 * Math.sin(line + 0.72 * Math.cos(line))
  const wave = 0.5 + 0.5 * Math.sin(z * 0.036 - x * 0.012)
  const plaza = x > 0 ? 0.24 + Math.min(0.76, Math.abs(z) / 632) : 1
  return plaza * Math.min(1, d / 94) * (6 + 19 * drift + 8 * wave + Math.min(1, d / 320) * 19 * drift)
}

function meadow(x: number, z: number, d: number) {
  const roll = Math.sin(0.014 * x + 0.007 * z) * 0.32 + Math.cos(0.024 * z - 0.007 * x) * 0.22
  return Math.min(1, d / 128) * Math.min(d, 330) * (0.15 + 0.13 * roll + 0.017 * Math.cos(x * 0.046 - z * 0.018))
}

function coast(x: number, z: number, d: number, base: number, random: Random) {
  const slope =
    0.34 +
    Math.cos(0.021 * z + 0.013 * x) * 0.15 +
    Math.sin(0.039 * x + 0.004 * z) * 0.073 +
    Math.sin(0.011 * z - 0.027 * x) * 0.054
  const rise = Math.min(0.3, d / 750) * d * slope * 1.65
  const terrace = x > -74 && z > -355 && z < 350
  const y = terrace ? -0.45 : base - 1.96 + rise + random.between(-0.034, 0.035) * Math.min(d, 68)
  const shore = Math.max(0, x - 31, (Math.abs(z) - 595) * 0.5 + x * 0.44)
  return Math.min(-0.45, y) + Math.max(0, y) * Math.min(1, Math.max(0, (11 - x) / 134)) - shore * 0.91
}

// Keep the terrain cut below the road, then raise the valley floor away from it.
export function relief(track: Track) {
  const alpine = track.id === 'alpine'
  const coastal = track.id === 'costa'
  const rock = new THREE.Color(0x93806b)
  const random = new Random(704)
  const step = coastal ? 10 : 12,
    cols = coastal ? 137 : 200,
    rows = 206
  const grid = new THREE.PlaneGeometry(cols * step, rows * step, cols, rows)
  grid.rotateX(-Math.PI / 2)
  grid.translate(coastal ? -640 : -470, 0, 0)
  const pos = grid.attributes.position
  const road = corridor(track)
  const tint = new THREE.Color()
  const colors = []
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i)
    const { base, gap } = road.nearest(x, z)
    const d = Math.max(0, gap - 15)
    if (coastal) {
      const y = coast(x, z, Math.max(0, gap - 22), base, random)
      pos.setY(i, y)
      tint.setHex(random.pick([0x79783f, 0x696d34, 0x76743c, 0x847940]))
      if (y > 52) tint.lerp(rock, Math.min(1, (y - 52) / 23))
    } else if (alpine) {
      const hill = meadow(x, z, d)
      pos.setY(i, base - 1.94 + hill)
      tint.setHex(random.pick([0x77a046, 0x729939, 0x809e4c, 0x71953d]))
      tint.multiplyScalar(1 - Math.min(0.64, hill / 130))
    } else {
      pos.setY(i, base - 1.94 + sand(x, z, d))
      tint.setHex(random.pick([0xeab474, 0xe1a869, 0xebb47b, 0xe4ad6c]))
    }
    colors.push(tint.r, tint.g, tint.b)
  }
  grid.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  grid.computeVertexNormals()
  // Interpolate the actual rendered triangle for props on steep or uneven ground.
  function height(x: number, z: number) {
    const a = (x - pos.getX(0)) / step,
      b = (z - pos.getZ(0)) / step
    const i = Math.floor(a) + Math.floor(b) * (cols + 1)
    const u = a % 1,
      v = b % 1
    const p = pos.getY(i + 1),
      q = pos.getY(i + cols + 1)
    return u + v <= 1
      ? (1 - u - v) * pos.getY(i) + u * p + v * q
      : (u + v - 1) * pos.getY(i + cols + 2) + (1 - v) * p + (1 - u) * q
  }
  return { grid, height, free: road.free }
}

export type Land = ReturnType<typeof relief>

export function landscape(track: Track, scene: THREE.Scene) {
  const land = relief(track)
  const random = new Random(140)
  const map = paint(256, 256, (ctx) => {
    ctx.fillStyle = '#fcfcfa'
    ctx.fillRect(0, 0, 256, 256)
    if (track.id === 'dunes') {
      ctx.strokeStyle = 'rgba(128,76,24,.1)'
      for (let y = 0; y < 256; y += 6) {
        ctx.beginPath()
        for (let x = 0; x <= 256; x += 4) ctx.lineTo(x, y + Math.sin((x * Math.PI) / 128 + y * 0.04) * 3)
        ctx.stroke()
      }
    }
    ctx.fillStyle = track.id !== 'dunes' ? 'rgba(38,36,13,.25)' : 'rgba(72,26,13,.11)'
    for (let i = 0; i < 20000; i++) ctx.fillRect(random.next() * 256, random.next() * 256, 2, 2)
  })
  map.repeat.set(76, 78)
  const surface = new THREE.Mesh(land.grid, new THREE.MeshLambertMaterial({ map, vertexColors: true }))
  surface.receiveShadow = true
  scene.add(surface)
  return land
}

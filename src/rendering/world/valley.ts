import type { Land } from './terrain'
import * as THREE from 'three'
import { LENGTH, sample } from '../../app/track'
import { paint, Props, quad, Random } from './mesh'

function treeMap(random: Random, cypress: boolean) {
  const map = paint(512, 640, (ctx) => {
    ctx.fillStyle = '#493628'
    ctx.fillRect(243, 154, 24, 486)
    ctx.fillStyle = '#735441'
    ctx.fillRect(245, 154, 6, 470)
    const branches = Array.from({ length: cypress ? 150 : 97 }, () => {
      const a = random.between(0, Math.PI * 2)
      const r = Math.sqrt(random.next())
      const y = cypress ? random.between(61, 495) : 187 + r * Math.cos(a) * 101
      const width = cypress ? 68 * Math.sin((0.97 * Math.PI * y) / 640) : 193
      const x = 256 + width * Math.sin(a) * r
      const size = cypress ? 20 + y * 0.03 : random.between(43, 63)
      return { x, y, size }
    }).sort((a, b) => b.y - a.y)
    for (const { x, y } of branches) {
      ctx.beginPath()
      ctx.moveTo(256, cypress ? y + 50 : 419)
      ctx.quadraticCurveTo(256 + (x - 256) * 0.56, y + 64, x, y)
      ctx.strokeStyle = '#49392a'
      ctx.lineWidth = cypress ? 3 : 8
      ctx.stroke()
    }
    const leaves = cypress
      ? ['#1f2f1d', '#344723', '#405725', '#52652f', '#627e35']
      : ['#24361c', '#414e22', '#55662c', '#677933', '#899041']
    for (const { x, y, size } of branches) {
      for (let i = 0; i < 205; i++) {
        const dx = random.between(-1, 1),
          dy = random.between(-1, 1)
        if (dx * dx + dy * dy > 1) continue
        const light = 1.8 - dx * 0.6 - dy * 1.5 + random.between(-1.66, 1.66)
        ctx.fillStyle = leaves[Math.min(4, Math.max(0, Math.round(light)))]
        ctx.beginPath()
        ctx.ellipse(
          x + size * dx,
          y + size * dy * 0.87,
          random.between(2, 7),
          random.between(3, 10),
          dx,
          0,
          Math.PI * 2
        )
        ctx.fill()
      }
    }
  })
  return new THREE.MeshLambertMaterial({
    map,
    alphaTest: 0.44,
    side: THREE.DoubleSide,
    alphaToCoverage: true,
  })
}

function villa(random: Random, props: Props, x: number, y: number, z: number) {
  const color = random.pick([0xd8b185, 0xf4b584, 0xe8ce97, 0xe8b29b, 0xf3e5cd, 0xcc8863])
  const w = random.between(10, 15),
    h = random.between(9, 18)
  const facing = random.pick([0, Math.PI / 2, Math.PI, -Math.PI / 2])
  props.box(color, x, y + h / 2 - 3.9, z, w, h + 8, 10, facing)
  const panel = (
    offset: number,
    vertical: number,
    depth: number,
    width: number,
    height: number,
    length: number,
    color: number,
    pitch = 0
  ) => {
    props.box(
      color,
      x + Math.cos(facing) * offset + Math.sin(facing) * depth,
      y + vertical,
      z + Math.cos(facing) * depth - Math.sin(facing) * offset,
      width,
      height,
      length,
      facing,
      pitch
    )
  }
  panel(0, h, 0, w + 0.6, 0.37, 10.5, 0xf1decd)
  for (const side of [-1, 1]) {
    panel(0, h + 0.79, side * 2.62, w + 0.82, 0.46, 5.71, 0xa84929, side * 0.262)
    for (let j = 1; j < h - 1; j += 3.3) {
      for (const dx of [-0.32, 0, 0.32]) panel(dx * w, h - j - 0.71, side * 5, 2.12, 1.85, 0.22, 0x283a34)
    }
  }
  panel(-0.31 * w, h + 1.87, 0, 0.83, 1.96, 0.83, 0xdac4ac)
}

export function valley(props: Props, terrain: Land) {
  const random = new Random(91)
  const pine = treeMap(random, false),
    cypress = treeMap(random, true)
  function plant(x: number, z: number, cyp: boolean, height: number) {
    const y = terrain.height(x, z)
    if (!terrain.free(x, z, cyp ? 5 : 10) || y < -2 || !Number.isFinite(y)) return
    const color = random.pick([0xffffff, 0xe0cd98, 0xacc58f, 0xd8e891, 0xc8d08e])
    const yaw = random.next() * Math.PI
    const h = height * 1.14
    for (const a of [yaw, yaw + Math.PI / 2]) {
      props.add(quad, cyp ? cypress : pine, color, x, y + 0.42 * h, z, h * (cyp ? 0.81 : 1.13), h, 1, a)
    }
  }
  for (let s = 185; s < LENGTH - 175; s += random.between(5, 10)) {
    const side = random.next() < 0.5 ? 1 : -1
    if (side > 0 && (s < 400 || s > LENGTH - 440)) continue
    const p = sample(s, random.between(21, 38) * side)
    plant(p.x, p.z, Math.sin(s * 0.018) > 0.15, random.between(7, 17))
  }
  for (const [cx, cz] of [
    [-309, -658],
    [-125, -555],
    [-894, -703],
    [-1034, -161],
    [-742, 440],
    [-140, -21],
    [-534, 606],
  ]) {
    for (let i = 0; i < 220; i++) {
      const x = cx + random.between(-95, 95),
        z = cz + random.between(-95, 95)
      if (cx === -140 && x < -220) continue
      plant(x, z, random.next() < 0.25, random.between(9, 21))
    }
    for (let i = -3; i <= 3; i++) {
      for (let j = -3; j <= 3; j++) {
        if (random.next() < 0.35) continue
        const x = cx + i * 18 + random.between(-3, 3),
          z = cz + j * 15 + random.between(-2, 2)
        if (cx === -140 && x < -190) continue
        const y = terrain.height(x, z)
        if (terrain.free(x, z, 13) && y > -1) villa(random, props, x, y, z)
      }
    }
  }
}

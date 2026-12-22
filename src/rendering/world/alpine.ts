import * as THREE from 'three'
import { LENGTH, sample } from '../../app/track'
import { paint, Props, quad, Random } from './mesh'
import type { Land } from './terrain'

function firBranches() {
  const random = new Random(95)
  const map = paint(384, 768, (ctx) => {
    ctx.fillStyle = '#49321e'
    ctx.fillRect(186, 35, 13, 735)
    for (let j = 0; j < 170; j++) {
      const t = (170 - j) / 170
      const y = 15 + t * 561
      const shade = 0.25 + 0.71 * random.next()
      const side = j % 2 ? 1 : -1
      const span = side * (0.47 + 0.53 * random.next()) * (18 + 137 * t)
      const descent = 31 + random.between(6, 77) * t
      for (let i = 0; i < 38; i++) {
        const u = i / 38
        const x = 192 + span * u
        const h = y + descent * ((u - 0.79) ** 2 * -1.4 + 0.87)
        const drop = (1 - u) * random.between(11, 87)
        ctx.fillStyle = shade < 0.41 ? '#172e29' : shade < 0.59 ? '#264532' : shade < 0.83 ? '#355632' : '#536e3e'
        ctx.beginPath()
        ctx.moveTo(x - side * 4, h)
        ctx.lineTo(x + side * 8, h - 5)
        ctx.lineTo(x + side * random.between(3, 23), h + drop)
        ctx.fill()
        ctx.fillStyle = 'rgba(151,168,88,.52)'
        ctx.fillRect(x, h - random.between(0, 8), 3, 5)
      }
    }
  })
  return new THREE.MeshLambertMaterial({
    map,
    alphaTest: 0.46,
    side: THREE.DoubleSide,
    alphaToCoverage: true,
  })
}

function forest(props: Props, land: Land) {
  const random = new Random(1290)
  const fir = firBranches()
  function plant(x: number, z: number, near: boolean) {
    if (Math.abs(x) < 53 && z > -160 && z < 135) return
    if (!near && !land.free(x, z, 7)) return
    const y = land.height(x, z)
    const h = random.between(8, 22)
    const yaw = random.next() * Math.PI
    const color = random.pick([0xd1cda6, 0xe1eaa9, 0xc6e6cc, 0xf7ffe4, 0xd5e6a4])
    for (const angle of [yaw, yaw + Math.PI / 2]) {
      props.add(quad, fir, color, x, y + h * 0.41, z, h * 0.51, h, 1, angle, 0, 0, near)
    }
  }
  for (let s = 0; s < LENGTH; s += 5) {
    for (const side of [-1, 1]) {
      const p = sample(s, side * random.between(21, 49))
      if (Math.cos(s * 0.037 + side) > 0.77 || !land.free(p.x, p.z, 6)) continue
      plant(p.x, p.z, true)
    }
  }
  for (let i = 0; i < 4000; i++) {
    const x = random.between(-1180, 306),
      z = random.between(-843, 844)
    plant(x, z, false)
  }
}

function chalet(props: Props, x: number, y: number, z: number) {
  const dark = 0x423027,
    trim = 0x88603d,
    wood = 0x674029
  props.box(0xe2ddd1, x, y + 0.6, z, 11, 7.6, 14)
  props.box(wood, x, y + 6, z, 11.2, 3.8, 14.14)
  for (const side of [-1, 1]) {
    props.box(0x423735, x + 3.05 * side, y + 9.13, z, 7.12, 0.44, 15.78, 0, 0, -side * 0.48)
    props.box(dark, x, y + 4.16, z + side * 5.8, 13.67, 0.33, 1.48)
    props.box(dark, x + side * 6.15, y + 4.14, z, 1.37, 0.38, 15)
    props.box(trim, x + side * 6.72, y + 5.06, z, 0.16, 1.41, 15)
    for (let i = -6; i <= 6; i++) {
      props.box(dark, x + side * 6.83, y + 4.95, z + i, 0.17, 1.16, 0.1)
    }
    for (const dz of [-4.8, 0, 4.8]) {
      for (const h of [2.37, 6.28]) {
        props.box(dark, x + side * 5.64, y + h, z + dz, 0.28, 2.18, 2.35)
        props.box(0x89a3a9, x + side * 5.8, y + h, z + dz, 0.08, 1.95, 2.11)
        props.box(trim, x + side * 5.9, y + h, z + dz, 0.07, 0.13, 2.1)
        props.box(trim, x + side * 5.9, y + h, z + dz, 0.07, 2.1, 0.13)
      }
    }
  }
  props.box(wood, x, y + 8.34, z, 7.62, 1.79, 14)
  props.box(wood, x, y + 9.56, z, 3.46, 0.98, 14)
  props.box(0xc2b3a4, x + 1.22, y + 10.78, z + 3.5, 1.14, 3.15, 1.1)
}

function cableway(props: Props, land: Land) {
  const steel = 0x3b4850
  function point(t: number) {
    return { x: -111 + t * 251, y: 31 + 26 * t - 9 * Math.sin(Math.PI * t), z: -188 - t * 117 }
  }
  for (const t of [0, 1]) {
    const p = point(t)
    const base = land.height(p.x, p.z)
    props.box(steel, p.x, (p.y + base) * 0.5, p.z, 1, p.y - base + 1.5, 1)
    props.box(steel, p.x, p.y, p.z, 1.44, 0.57, 6.4)
  }
  for (let i = 0; i < 42; i++) {
    const p = point(i / 42),
      q = point((i + 1) / 42)
    props.beam(steel, p, q, 0.103)
    if (i % 8 !== 4) continue
    props.box(steel, p.x, p.y - 1, p.z, 0.21, 2, 0.21)
    props.box(0xde221c, p.x, p.y - 3.74, p.z, 3.44, 1.56, 2.91)
    props.box(0x132932, p.x, p.y - 2.58, p.z, 3.42, 1.27, 2.9)
    props.box(steel, p.x, p.y - 1.87, p.z, 3.48, 0.27, 2.99)
  }
}

export function alpine(props: Props, land: Land) {
  forest(props, land)
  for (let s = 0; s < LENGTH; s += 291) {
    const side = s % 2 === 0 ? 1 : -1
    for (let i = 0; i < 4; i++) {
      const p = sample(s + i * 27, (i % 2 ? 81 : 64) * side)
      if (!land.free(p.x, p.z, 20)) continue
      chalet(props, p.x, land.height(p.x, p.z), p.z)
    }
  }
  cableway(props, land)
}

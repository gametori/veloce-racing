import { wallAt } from '../../simulation/limits'
import { gantryPosition } from './clearance'
import * as THREE from 'three'
import { activeTrack, sample } from '../../app/track'
import { theme } from './theme'
import { paint, Props, quad, Random } from './mesh'
import { label } from './pavement'

const metal = 0x7f8587
const steel = 0x414955
const dark = 0x202a32
const silver = 0xdad9d2
const red = activeTrack.id === 'dunes' ? 0x109ba9 : activeTrack.id === 'alpine' ? 0x1c599d : 0xe01e2f
const glass = new THREE.MeshLambertMaterial({ color: 0x405060 })
const panes = new THREE.BoxGeometry()

function crowdStrip(seed: number) {
  const rnd = new Random(seed)
  const map = paint(1024, 128, (ctx) => {
    const shirts = [
      '#f3f1eb',
      '#b92418',
      '#c62521',
      '#1d2839',
      '#324762',
      '#d52a22',
      '#faaf28',
      '#f7ebda',
      '#467da5',
      '#222e3b',
      '#a01616',
    ]
    function ellipse(x: number, y: number, w: number, h: number, fill: string) {
      ctx.fillStyle = fill
      ctx.beginPath()
      ctx.ellipse(x, y, w, h, 0, 0, 2 * Math.PI)
      ctx.fill()
    }
    for (let i = 0; i < 20; i++) {
      if (rnd.next() < 0.065) continue
      const x = (i + 0.5) * 51 + rnd.between(-3, 3)
      const y = rnd.between(27, 44)
      const skin = rnd.pick(['#edbb96', '#d3996e', '#ac6e54', '#624331'])
      const shirt = rnd.pick(shirts)
      const pants = rnd.pick(['#15202d', '#192031', '#1a191e', '#25374a'])
      ctx.fillStyle = pants
      ctx.fillRect(x - 16, y + 37, 32, 57)
      ctx.fillStyle = 'rgba(2,4,7,.49)'
      ctx.fillRect(x - 2, y + 48, 6, 51)
      const up = rnd.next() < 0.23
      for (const sign of [-1, 1]) {
        const a = up ? -0.35 : 0
        const start = y + (up ? -20 : 12)
        ctx.save()
        ctx.translate(x + sign * 16, y + 17)
        ctx.rotate(sign * a)
        ctx.fillStyle = skin
        ctx.fillRect(-4, start - y - 15, 8, 39)
        ctx.fillStyle = shirt
        ctx.fillRect(-5, up ? -10 : -5, 10, 19)
        ctx.restore()
      }
      ctx.fillStyle = shirt
      ctx.fillRect(x - 15, y + 14, 30, 32)
      ellipse(x, y + 16, 17, 9, shirt)
      ctx.fillStyle = 'rgba(9,6,19,.35)'
      ctx.fillRect(x + 7, y + 14, 8, 31)
      ctx.fillRect(x - 15, y + 39, 30, 7)
      ellipse(x, y + 4, 8.5, 11, skin)
      ellipse(x, y - 1, 9, 7, rnd.pick(['#171311', '#60422a', '#281d18', '#482c1f']))
      if (rnd.next() < 0.66) {
        const cap = rnd.pick(['#fcf0de', '#bf161f', '#822218', '#131e2b'])
        ellipse(x, y - 3, 9.5, 6, cap)
        ctx.fillStyle = cap
        ctx.fillRect(x - 12, y - 3, 23, 3)
      }
      ctx.fillStyle = 'rgba(21,8,3,.39)'
      ctx.fillRect(x - 8, y + 1, 16, 4)
    }
  })
  return new THREE.MeshLambertMaterial({
    map,
    alphaTest: 0.51,
    side: THREE.DoubleSide,
    alphaToCoverage: true,
  })
}

function banner(text: string, bg: string, fg = '#fffaf4') {
  const map = paint(1024, 128, (ctx) => {
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, 1024, 128)
    ctx.fillStyle = fg
    label(ctx, text, 512, 68, Math.min(886, text.length * 76), 74)
    for (const start of [16, 926]) {
      ctx.beginPath()
      for (let i = 0; i < 3; i++) {
        const x = start + 21 * i
        ctx.moveTo(x, 98)
        ctx.lineTo(x + 28, 30)
        ctx.lineTo(x + 40, 30)
        ctx.lineTo(x + 12, 98)
      }
      ctx.fill()
    }
  })
  return new THREE.MeshLambertMaterial({ map })
}

function grandstands(props: Props) {
  const fans = [crowdStrip(113), crowdStrip(258), crowdStrip(399)]
  const rnd = new Random(33)
  const front = banner(theme.title, '#182533')
  const fascia = banner('V E L O C E', theme.accent)
  for (const [mid, blocks] of theme.stands) {
    const length = blocks * 27
    for (const z of [mid - length / 2, mid + length / 2]) {
      for (let j = 0; j < 19; j++) {
        const x = 17 + j * 0.89
        const y = 2.39 + j * 0.425
        props.box(metal, x, y - 0.28, z, 0.89, 0.72, 0.23)
        if (j % 3 === 0) props.box(metal, x, y + 0.48, z, 0.072, 1.15, 0.078)
      }
      props.beam(silver, { x: 16.5, y: 3.18, z }, { x: 33, y: 11.05, z }, 0.086)
      props.beam(silver, { x: 16.5, y: 3.54, z }, { x: 33, y: 11.41, z }, 0.086)
      props.beam(steel, { x: 17, y: 0.18, z }, { x: 32, y: 9.07, z }, 0.19)
      props.beam(steel, { x: 18, y: 2.79, z }, { x: 32, y: 0.12, z }, 0.19)
      // Three small profile groups at the ends of each stepped grandstand.
      for (let j = 0; j < 19; j++) {
        const side = z < mid ? 1 : -1
        const x = 16.95 + j * 0.89,
          y = 2.42 + j * 0.425,
          edge = z + side * 0.56
        props.box(dark, x - 0.16, y + 0.27, edge, 0.36, 0.47, 0.37)
        props.box(rnd.pick([0xcf2b22, 0xb39472, 0xc3d2d9, 0x172534]), x, y + 0.65, edge, 0.31, 0.48, 0.39)
        props.box(0xa3765f, x - 0.04, y + 1.01, edge, 0.21, 0.23, 0.22)
        props.box(rnd.pick([0xe3211b, 0x39241c, 0xb3a487]), x - 0.06, y + 1.12, edge, 0.31, 0.1, 0.24)
      }
    }
    props.box(dark, 25, 1.1, mid, 17, 2.45, length)
    props.box(steel, 25, 5.72, mid, 18.1, 0.9, length, 0, 0, 0.445)
    props.box(dark, 33.56, 11.56, mid, 0.35, 2.42, length)
    for (let j = 0; j < 19; j++) {
      const x = 16.91 + j * 0.89
      const y = 2.35 + j * 0.425
      props.box(0x656867, x, y - 0.26, mid, 0.89, 0.62, length)
      props.box(0x1d2e43, x + 0.23, y + 0.15, mid, 0.44, 0.38, length - 0.23)
      for (let i = 0; i < blocks * 2; i++) {
        const z = mid - length / 2 + (i + 0.5) * 13.5
        const tint = j < 8 ? 0xffffff : j < 11 ? 0xd2d3d9 : 0xb1b5c1
        props.add(quad, rnd.pick(fans), tint, x - 0.11, y + 0.74, z, 12.51, 1.79, 1, -Math.PI / 2, 0, 0, false)
        if (i % 2 === 0) {
          props.box(metal, x, y + 0.39, z - 6.72, 0.053, 0.93, 0.063)
          props.box(silver, x, y + 0.74, z - 6.72, 1.04, 0.06, 0.06, 0, 0, 0.445)
        }
      }
    }
    props.box(silver, 25, 14.45, mid, 20, 0.27, length + 0.1, 0, 0, -0.162)
    props.box(steel, 25, 14.15, mid, 20, 0.37, length + 0.1, 0, 0, -0.162)
    props.box(silver, 15.22, 15.62, mid, 0.37, 1, length + 0.14)
    props.box(silver, 16.39, 2.4, mid, 0.3, 0.11, length)
    props.box(silver, 16.39, 3.29, mid, 0.1, 0.08, length)
    props.box(silver, 33.3, 11.2, mid, 0.25, 1.85, length)
    for (let i = 0; i < blocks; i++) {
      const z = mid + (i + 0.5) * 27 - length / 2
      for (const o of [-6.75, 6.75]) {
        props.add(quad, front, 0xffffff, 16.46, 1.5, z + o, 13.46, 1.72, 1, -Math.PI / 2)
        props.add(quad, fascia, 0xffffff, 15.02, 15.64, z + o, 13.46, 0.9, 1, -Math.PI / 2)
      }
    }
    for (let i = 0; i <= blocks * 6; i++) {
      const z = mid - length / 2 + i * 4.5
      props.box(metal, 16.4, 2.85, z, 0.08, 0.91, 0.09)
      props.box(steel, 33.7, 7, z, 0.4, 14, 0.35)
      props.box(steel, 25, 13.5, z, 19, 0.21, 0.18, 0, 0, -0.163)
      props.beam(steel, { x: 33.6, y: 11.1, z }, { x: 15.3, y: 15.55, z }, 0.16)
      if (i % 3 === 0) {
        props.box(silver, 32, 14.9, z, 0.22, 5.5, 0.22)
        props.beam(silver, { x: 32, y: 17.65, z }, { x: 18.6, y: 15.53, z }, 0.09)
      }
    }
  }
}

function pits(props: Props) {
  const strip = banner(theme.team, theme.accent)
  const marque = banner(theme.title, '#f7f4eb', '#172232')
  props.box(0x65686a, -20, -0.19, -45, 23, 0.24, 260)
  props.box(0x7e8483, -32.4, 4.1, -45, 14.6, 8.7, 218)
  props.box(dark, -25.05, 2.08, -45, 0.23, 4.2, 218)
  props.add(panes, glass, 0xffffff, -24.6, 7.5, -45, 1.47, 4.4, 218)
  for (let i = 0; i < 18; i++) {
    const z = 57 - i * 12
    props.box(0x45484a, -24.8, 1.9, z, 0.16, 3.5, 8.8)
    props.box(silver, -24.7, 2, z + 5.83, 0.74, 4.2, 0.63)
    props.box(dark, -24.68, 2, z - 5, 0.49, 4, 1.18)
    props.box(silver, -24.64, 4, z, 0.45, 0.27, 12)
    props.add(quad, i % 3 ? marque : strip, 0xffffff, -24.31, 4.72, z, 11.99, 1.15, 1, Math.PI / 2)
    props.box(i % 3 ? dark : red, -16.18, 1.15, z, 2.9, 2.41, 4.6)
    props.box(silver, -16.17, 2.41, z, 3.3, 0.17, 4.89)
    props.box(metal, -25.7, 10.96, z, 0.12, 3.76, 0.12)
    props.box(silver, -26.03, 12.02, z, 0.8, 1.38, 2.33)
    for (let j = -5; j <= 5; j += 2) {
      props.box(steel, -23.76, 7.28, z + j, 0.23, 4.38, 0.076)
      props.box(0x292e33, -24.61, 2, z + j, 0.14, 3, 0.08)
    }
  }
  for (const y of [5.43, 7.48, 9.55]) {
    props.box(silver, -30, y, -45, 16.65, 0.26, 218)
    props.box(dark, -30, y - 0.2, -45, 16.42, 0.18, 218)
  }
  props.box(red, -26.4, 10, -45, 11.5, 0.29, 218)
  tower(props)
}

function tower(props: Props) {
  const facade = paint(1024, 256, (ctx) => {
    const reflect = ctx.createLinearGradient(0, 0, 0, 256)
    reflect.addColorStop(0, '#0c2132')
    reflect.addColorStop(0.17, '#2c485c')
    reflect.addColorStop(0.61, '#587485')
    reflect.addColorStop(0.82, '#375364')
    reflect.addColorStop(1, '#132533')
    ctx.fillStyle = reflect
    ctx.fillRect(0, 0, 1024, 256)
    for (let i = 0; i < 10; i++) {
      const x = i * 102.4
      ctx.fillStyle = i % 3 ? 'rgba(0,15,26,.15)' : 'rgba(248,208,160,.19)'
      ctx.fillRect(x, 0, 100, 256)
      ctx.fillStyle = '#17202e'
      ctx.fillRect(x, 0, 6, 256)
      ctx.fillStyle = '#c2c7b7'
      ctx.fillRect(x + 6, 0, 3, 256)
      if (i % 3 === 1) {
        ctx.fillStyle = '#ebd1a1'
        ctx.fillRect(x + 20, 63, 61, 4)
      }
    }
  })
  const windows = new THREE.MeshBasicMaterial({ map: facade })
  const badge = banner('V E L O C E', theme.accent)
  props.box(dark, -32, 14.8, -105, 14.8, 29.6, 16)
  for (let i = 0; i < 5; i++) {
    const y = 13 + i * 3.52
    props.add(quad, windows, 0xffffff, -32, y, -96.92, 14.82, 3.44, 1)
    props.add(quad, windows, 0xffffff, -24.46, y, -105, 16.06, 3.44, 1, Math.PI / 2)
    props.add(quad, windows, 0xffffff, -32, y, -113.08, 14.82, 3.44, 1, Math.PI)
    props.box(steel, -31.2, y + 1.56, -105, 18.2, 0.45, 18.2)
    props.box(silver, -31.2, y + 1.87, -105, 18.3, 0.2, 18.3)
    props.box(steel, -22.4, y - 0.73, -105, 0.085, 0.082, 18)
    props.box(steel, -31.11, y - 0.73, -95.97, 17.6, 0.082, 0.079)
    for (let j = 0; j < 6; j++) {
      props.box(steel, -22.4, y - 1.18, -112.6 + 3.1 * j, 0.085, 0.97, 0.081)
      props.box(steel, -38.8 + 3.1 * j, y - 1.18, -95.97, 0.085, 0.97, 0.081)
    }
  }
  props.box(red, -39.5, 19, -96.61, 0.85, 22.81, 1.04)
  props.box(steel, -31, 29.9, -105, 21, 0.78, 20)
  props.add(quad, badge, 0xffffff, -31, 29.7, -94.87, 20.99, 1.82, 1)
  props.box(silver, -31, 30.63, -105, 22, 0.27, 21)
  props.box(steel, -31, 31.27, -105, 8, 1.44, 7.65)
  for (const x of [-34, -30, -26]) {
    props.box(silver, x, 35, -105, 0.17, x === -30 ? 10 : 7, 0.17)
    props.box(steel, x, 34, -105, 1.1, 1.3, 0.44)
    props.box(red, x, 37.2, -105, 0.25, 0.26, 0.25)
  }
}

function gantry(props: Props, s: number, ad: THREE.Material, start = false) {
  const center = sample(s)
  const yaw = -center.heading
  const h = center.y
  const box = (
    offset: number,
    height: number,
    depth: number,
    width: number,
    thickness: number,
    length: number,
    color: number
  ) => {
    const p = sample(s + depth, offset)
    props.box(color, p.x, h + height, p.z, width, thickness, length, yaw)
  }
  for (const side of [-1, 1]) {
    box(14 * side, 4, 0, 1.6, 9.5, 2.1, dark)
    box(14 * side, 4.7, -1.08, 1.5, 7.5, 0.07, red)
    box(0, 7.43, side, 29.7, 0.12, 0.17, steel)
    box(0, 9.37, side, 29.7, 0.12, 0.17, steel)
    for (let j = -14; j <= 14; j += 2) box(j, 8.51, side, 0.13, 2, 0.13, steel)
  }
  box(0, 8.42, 0, 29.7, 2, 1.94, dark)
  const p = sample(s - 1.15)
  props.add(quad, ad, 0xffffff, p.x, h + 8.4, p.z, 29.66, 2.24, 1, yaw)
  if (!start) return
  box(0, 6.48, 0, 5.97, 1.86, 1.3, dark)
  const lamp = new THREE.CircleGeometry(0.15, 12)
  const signal = new THREE.MeshBasicMaterial()
  for (let j = -2; j <= 2; j++) {
    box(j * 1.17, 6.48, -0.69, 0.94, 1.74, 0.14, 0x080b0e)
    for (let i = 0; i < 4; i++) {
      for (const dx of [-0.21, 0.21]) {
        props.add(
          lamp,
          signal,
          i < 2 ? 0x611a14 : 0x1c2428,
          j * 1.17 + dx,
          7.06 - i * 0.4,
          -s + 0.78,
          1,
          1,
          1,
          0,
          0,
          0,
          false
        )
      }
    }
  }
}

function brakingBoards(props: Props) {
  for (const distance of [50, 100, 150]) {
    const nums = paint(256, 128, (ctx) => {
      ctx.fillStyle = '#f3f5f6'
      ctx.fillRect(0, 0, 256, 128)
      ctx.fillStyle = '#131924'
      label(ctx, String(distance), 128, 71, distance === 50 ? 138 : 201, 92)
    })
    const board = new THREE.MeshLambertMaterial({ map: nums })
    for (const bend of activeTrack.bends) {
      const side = Math.sign(sample(bend + 20).curvature) || 1
      const p = sample(bend - distance, -side * (wallAt(bend - distance, -side, activeTrack) + 1.2))
      props.box(steel, p.x, p.y + 0.93, p.z, 0.09, 1.94, 0.09, -p.heading)
      props.add(quad, board, 0xffffff, p.x, p.y + 2, p.z, 2.04, 1.02, 1, -p.heading + 0.18 * side)
    }
  }
}

export function circuit(props: Props) {
  grandstands(props)
  pits(props)
  const main = banner(theme.title + '   •   ' + theme.event, theme.primary)
  const alternate = banner('V E L O C E', theme.accent)
  gantry(props, 65, main, true)
  theme.gates.forEach((target, i) => {
    const s = gantryPosition(activeTrack, target)
    if (s !== null) gantry(props, s, i % 2 === 0 ? alternate : main)
  })
  brakingBoards(props)
}

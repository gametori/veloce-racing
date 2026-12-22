import { wallAt } from '../../simulation/limits'
import { activeTrack } from '../../app/track'
import * as THREE from 'three'
import { paint, Props, Random } from './mesh'

const white = 0xefece5
const silver = 0x999b9f

// Each palm has a bent, ribbed trunk and separate drooping, split fronds.
export function palmetto(props: Props) {
  const random = new Random(7381)
  const trunk = new THREE.CylinderGeometry(0.12, 0.21, 1, 9, 11)
  const stem = trunk.attributes.position
  for (let i = 0; i < stem.count; i++) {
    const s = stem.getY(i) + 0.5
    stem.setX(i, stem.getX(i) + 0.54 * s * s)
  }
  trunk.computeVertexNormals()
  const bark = new THREE.MeshLambertMaterial({
    map: paint(32, 512, (ctx) => {
      ctx.fillStyle = '#58432f'
      ctx.fillRect(0, 0, 32, 512)
      for (let i = 0; i < 512; i += 7) {
        ctx.fillStyle = '#9c8062'
        ctx.fillRect(0, i, 32, 4)
      }
    }),
  })
  const blade = new THREE.PlaneGeometry(1, 1, 16, 4)
  const points = blade.attributes.position
  for (let i = 0; i < points.count; i++) {
    const t = points.getX(i) + 0.5
    const z = points.getY(i)
    points.setXYZ(i, t, 0.29 * Math.sin(t * Math.PI) - 0.26 * t - 0.28 * Math.abs(z), z)
  }
  blade.computeVertexNormals()
  const map = paint(512, 192, (ctx) => {
    for (let j = 0; j < 2; j++) {
      for (let i = 0; i < 80; i++) {
        const t = i / 80
        const x = 440 * t
        const height = (j === 0 ? -1 : 1) * random.between(41, 93) * Math.pow(Math.sin(Math.PI * t), 0.5)
        ctx.fillStyle = random.pick(['#3d5831', '#718638', '#9ca946', '#82a044', '#48652a'])
        ctx.beginPath()
        ctx.moveTo(x, 96)
        ctx.lineTo(x + 13, 96)
        ctx.quadraticCurveTo(x + 40, 96 + height * 0.84, x + 70, 96 + height)
        ctx.closePath()
        ctx.fill()
      }
    }
    ctx.fillStyle = '#96a853'
    ctx.fillRect(0, 94, 502, 4)
  })
  const leaf = new THREE.MeshLambertMaterial({
    map,
    side: THREE.DoubleSide,
    alphaTest: 0.43,
    alphaToCoverage: true,
  })
  function plant(x: number, z: number, h: number, base = -0.51) {
    props.add(trunk, bark, 0xffffff, x, h / 2 + base, z, 1, h, 1)
    for (let i = 0; i < 23; i++) {
      const a = i * 2.4
      const length = random.between(2.66, 4.22)
      const tilt = random.between(-0.19, 0.2) + (i / 23) ** 3 * 1.48
      props.add(
        blade,
        leaf,
        i < 9 ? 0x95ad68 : 0xffffff,
        x + 0.54,
        h + base - 0.05,
        z,
        length,
        length,
        0.94,
        a,
        0,
        tilt
      )
    }
  }
  return { plant, random }
}

function regatta(props: Props) {
  const random = new Random(2071)
  const hull = new THREE.SphereGeometry(1, 14, 6)
  const paintwork = new THREE.MeshPhongMaterial({ color: 0xffffff, specular: 0x999999 })
  const fabric = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide })
  const sail = new THREE.BufferGeometry()
  sail.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([0, 0, 0, 1, 0.08, 0, 0, 1, 0, 0.37, 0.35, 0.145], 3)
  )
  sail.setIndex([0, 1, 3, 1, 2, 3, 2, 0, 3])
  sail.computeVertexNormals()
  for (let z = -345; z < 520; z += random.between(15, 37)) {
    const x = random.between(65, 102)
    const size = random.between(11, 26)
    const yaw = random.between(-1.7, 0.61)
    props.add(hull, paintwork, white, x, -5.2, z, size * 0.44, size * 0.084, size * 0.142, yaw)
    props.add(hull, paintwork, 0x536679, x, -4.52, z, size * 0.31, size * 0.071, size * 0.134, yaw)
    props.box(silver, x, size / 2 - 4, z, 0.131, size, 0.131)
    props.add(
      sail,
      fabric,
      random.pick([0xfffaf6, 0xe8e2db, 0xc5d2dd]),
      x,
      -3,
      z,
      size * 0.39,
      size * 0.91,
      size * 0.62,
      yaw
    )
    props.add(
      sail,
      fabric,
      random.pick([0xece4da, 0x517496, 0xece4da]),
      x,
      -2.7,
      z,
      size * 0.246,
      size * 0.76,
      size * 0.52,
      Math.PI + yaw - 0.2
    )
  }
}

export function flags(props: Props) {
  const flag = new THREE.PlaneGeometry(3, 1.85, 24, 6)
  const grid = flag.attributes.position
  for (let i = 0; i < grid.count; i++) {
    const x = grid.getX(i) + 1.5
    const y = grid.getY(i)
    grid.setXYZ(i, x, y - 0.21 * x + 0.17 * Math.sin(x * 3), Math.sin(4 * x + 0.45 * y) * 0.254)
  }
  flag.computeVertexNormals()
  const cloth = new THREE.MeshLambertMaterial({
    side: THREE.DoubleSide,
    map: paint(192, 96, (ctx) => {
      const country = activeTrack.id
      const bars =
        country === 'alpine'
          ? ['#df162e', '#fffefa', '#df162e']
          : country === 'dunes'
            ? ['#018146', '#fffefa', '#101215']
            : ['#078750', '#fcfaf4', '#e01b30']
      for (const [i, c] of bars.entries()) {
        ctx.fillStyle = c
        if (country === 'costa') ctx.fillRect(64 * i, 0, 64, 96)
        else ctx.fillRect(0, 32 * i, 192, 32)
      }
      if (country === 'dunes') {
        ctx.fillStyle = '#e5292f'
        ctx.fillRect(0, 0, 48, 96)
      }
    }),
  })
  for (const z of [-137, -125, -111, -33, 10, 22, 40, 131, 142, 153]) {
    props.box(silver, 16.21, 2.79, z, 0.077, 10.7, 0.077)
    props.add(flag, cloth, 0xffffff, 16.21, 7, z, 1, 1, 1, -1.49 + 0.001 * z)
  }
}

export function marina(props: Props) {
  const { plant, random } = palmetto(props)
  for (const z of [-231, -224, -187, -158, -152, -132, -122, 4, 29, 37, 148, 165, 169, 221, 234, 262, 301]) {
    const x = random.between(18, 26)
    if (x > wallAt(-z, 1, activeTrack) + 5) plant(x, z, z === 4 ? 7.5 : random.between(7, 12))
  }
  regatta(props)
}

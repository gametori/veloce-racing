import * as THREE from 'three'
import { LENGTH, sample } from '../../app/track'
import { paint, Props, Random, cube } from './mesh'
import type { Land } from './terrain'
import { palmetto } from './marina'

const chrome = 0xffd9ae
const steel = 0x544c5c

// Horizontal metallic ribs, tinted windows and reflected sunset across the skyline.
function facades(random: Random) {
  const map = paint(256, 1024, (ctx) => {
    const sky = ctx.createLinearGradient(0, 0, 0, 1024)
    sky.addColorStop(0, '#9a677f')
    sky.addColorStop(0.34, '#af7564')
    sky.addColorStop(0.52, '#ffbc76')
    sky.addColorStop(0.69, '#885864')
    sky.addColorStop(1, '#382b45')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, 256, 1024)
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = '#382e48'
      ctx.fillRect(0, i * 25.6, 256, 2.2)
      ctx.fillStyle = '#fff1d9'
      ctx.fillRect(0, i * 25.6 + 2.2, 256, 1.1)
      for (let j = 0; j < 12; j++) {
        ctx.fillStyle = random.next() < 0.081 ? '#ffce85' : 'rgba(26,25,51,' + random.between(0.2, 0.57) + ')'
        ctx.fillRect(j * 21.34, i * 25.6 + 3.4, 19.91, 22)
      }
    }
  })
  return new THREE.MeshBasicMaterial({ map })
}

function skyline(props: Props) {
  const random = new Random(3823)
  const glass = facades(random)
  const drum = new THREE.CylinderGeometry(0.41, 0.53, 1, 16)
  const spire = new THREE.CylinderGeometry(0.14, 0.53, 1, 12)
  function tower(x: number, z: number, w: number, h: number, style: number) {
    const body = style === 1 ? drum : cube
    const hue = random.pick([0xf0e4fc, 0xc6ffff, 0xfcddb9, 0xffead2, 0xc8acdd])
    props.add(body, glass, hue, x, (h - 4) / 2, z, w, h + 4, w, 0, 0, 0, false)
    props.add(body, glass, 0x484151, x, h + 1.7, z, w * 0.87, 3.6, w * 0.87, 0, 0, 0, false)
    if (style === 1) {
      const base = h + 1.8
      props.add(spire, glass, 0xffffff, x, base + 0.164 * h, z, w * 0.82, h * 0.33, w * 0.82, 0, 0, 0, false)
      props.box(chrome, x, base + 0.38 * h, z, 0.71, h * 0.21, 0.71)
      return
    }
    const top = h + random.between(4, 13)
    for (const side of [-1, 1]) {
      props.box(chrome, x - w * 0.49, top * 0.5, z + side * w * 0.46, 0.56, top, 1.1)
      props.box(steel, x + side * w * 0.49, h * 0.5, z + w * 0.49, 1.5, h, 0.98)
    }
    if (style === 2) {
      props.add(cube, glass, 0xffd5a7, x, h * 1.11, z, w * 0.72, h * 0.24, w * 0.72, 0, 0, 0, false)
      props.add(cube, glass, hue, x, h * 1.31, z, w * 0.44, h * 0.16, w * 0.44, 0, 0, 0, false)
      props.box(chrome, x, h * 1.43, z, 0.8, h * 0.18, 0.8)
    }
  }
  for (let z = -732; z < 741; z += random.between(37, 61)) {
    const x = random.between(255, 527)
    tower(x, z, random.between(20, 45), random.between(63, 147), random.pick([0, 1, 2]))
  }
  for (let x = -836; x < 197; x += random.between(38, 77)) {
    tower(x, random.between(-1010, -877), random.between(25, 42), random.between(47, 119), random.pick([0, 1]))
  }
  tower(231, 55, 23, 49, 1)
  tower(283, 140, 32, 52, 2)
  tower(206, -431, 31, 145, 2)
  tower(130, -363, 22, 91, 1)
  // The paired towers and suspended sky bridge overlook the north end of the straight.
  for (const x of [-44, 44]) tower(x, -783, 28, 154, 1)
  props.add(cube, glass, 0xffdcba, 0, 120, -783, 90, 13, 15)
  props.box(chrome, 0, 113, -783, 90, 1, 16)
}

function arches(props: Props) {
  const light = new THREE.MeshBasicMaterial({ color: 0xffd496 })
  for (const start of [279, LENGTH - 367]) {
    for (let i = 0; i < 4; i++) {
      const p = sample(start + i * 23)
      for (const dx of [-1, 1]) {
        const top = { x: dx * 6.2, y: 15.35, z: p.z - 6 }
        props.beam(chrome, { x: dx * 68, y: -4, z: p.z }, top, 1.13)
        props.beam(steel, { x: dx * 66, y: -4, z: p.z }, top, 0.43)
        props.beam(chrome, { x: dx * 64, y: -4, z: p.z - 12 }, top, 0.68)
      }
      props.box(steel, 0, 15.37, p.z - 6, 13.2, 1.09, 2.44)
      props.add(cube, light, 0xffffff, 0, 14.74, p.z - 6, 12.8, 0.16, 2.11, 0, 0, 0, false)
    }
  }
}

export function dunes(props: Props, land: Land) {
  skyline(props)
  arches(props)
  const { plant, random } = palmetto(props)
  for (const z of [-370, -343, -301, -259, -172, -32, -13, 1, 31, 52, 170, 216, 262, 338, 416]) {
    for (const side of [-1, 1]) {
      const x = z > -170 && z < 101 ? 23 : side * random.between(54, 68)
      if (side < 0 && z > -170 && z < 101) continue
      plant(x, z, z === 1 ? 7 : random.between(8, 14), land.height(x, z) - 0.54)
    }
  }
}

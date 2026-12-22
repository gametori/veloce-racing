import * as T from 'three'
import { type Finish, Parts, type Surface, tau } from './geometry'

const marks = {
  veloce: [0, 0.875, 1, 0.125],
  alta: [0, 0.75, 0.5, 0.125],
  orbit: [0.5, 0.75, 0.5, 0.125],
  team: [0, 0.625, 1, 0.125],
  flag: [0, 0.5, 0.5, 0.125],
  logotype: [0.5, 0.5, 0.5, 0.125],
  number: [0, 0, 0.5, 0.5],
  tire: [0.5, 0, 0.5, 0.5],
}

function tireMark(c: CanvasRenderingContext2D) {
  c.save()
  c.translate(1536, 1536)
  for (const sign of [0, Math.PI]) {
    c.rotate(sign)
    c.lineWidth = 11
    c.strokeStyle = '#ffc115'
    c.beginPath()
    c.arc(0, 0, 461, -0.82, 0.82)
    c.stroke()
    c.strokeStyle = '#e89911'
    c.lineWidth = 4
    c.beginPath()
    c.arc(0, 0, 389, -0.62, 0.62)
    c.stroke()
    c.fillStyle = '#a3a5ac'
    c.font = 'bold 18px Arial'
    c.fillText('DRY    /    730    R18', 0, -382)
    const letters = 'CORSA'
    c.save()
    c.rotate(-0.49)
    c.fillStyle = '#ffd21f'
    c.font = 'italic 1000 81px Arial, sans-serif'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    for (const letter of letters) {
      c.save()
      c.scale(1.47, 1)
      c.fillText(letter, 0, -436)
      c.restore()
      c.rotate(0.245)
    }
    c.restore()
    c.save()
    c.rotate(Math.PI / 2)
    c.fillStyle = '#ffc216'
    c.font = 'italic 900 38px Arial'
    c.fillText('S • 01', 0, -418)
    c.restore()
  }
  c.fillStyle = '#fff'
  c.fillRect(-480, -140, 39, 8)
  for (let i = 0; i < 14; i++) c.fillRect(389 + 5 * i, -217, i % 3 === 0 ? 4 : 2, 21)
  c.restore()
}

function atlas(number: number, detailed: boolean) {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = detailed ? 2048 : 512
  const c = canvas.getContext('2d')!
  c.scale(canvas.width / 2048, canvas.height / 2048)
  c.fillStyle = '#fff'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  function word(text: string, x: number, y: number, width: number, height: number, slant = 0.22) {
    c.save()
    c.translate(x, y)
    c.transform(1, 0, -slant, 1, 0, 0)
    c.font = '1000 200px Arial Black, Helvetica Neue, Arial, sans-serif'
    c.scale(width / c.measureText(text).width, height / 145)
    c.lineWidth = 9
    c.strokeStyle = c.fillStyle
    c.strokeText(text, 0, 10)
    c.fillText(text, 0, 10)
    c.restore()
  }
  word('V E L O C E', 1024, 122, 1920, 180)
  word('ALTA', 606, 379, 720, 158)
  c.beginPath()
  c.moveTo(36, 460)
  c.lineTo(187, 296)
  c.lineTo(222, 296)
  c.lineTo(176, 460)
  c.fill()
  word('ORBIT', 1630, 380, 738, 131, 0)
  c.beginPath()
  c.ellipse(1133, 384, 100, 56, -0.75, 0, tau)
  c.strokeStyle = '#fff'
  c.lineWidth = 27
  c.stroke()
  word('S C U D E R I A    V E L O C E', 1024, 626, 1970, 125)
  c.fillStyle = '#0a9684'
  c.fillRect(30, 832, 316, 128)
  c.fillStyle = '#fff'
  c.fillRect(346, 832, 316, 128)
  c.fillStyle = '#ff4325'
  c.fillRect(662, 832, 316, 128)
  c.fillStyle = '#fff'
  word('V E L O C E', 1536, 887, 930, 148)
  word(String(number), 517, 1493, number > 9 ? 742 : 640, 774, 0.27)
  tireMark(c)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  return map
}

// Two-over-two twill. The same linear data modulates both the diffuse tint
// and micro-roughness. Filtering the weave avoids shimmer on thin wishbones.
function carbonWeave() {
  const size = 64
  const data = new Uint8Array(size * size * 4)
  for (let i = 0; i < size * size; i++) {
    const x = i % size
    const y = Math.floor(i / size)
    const warp = ((x >> 3) + (y >> 3)) % 4 < 2
    const strand = (((warp ? x : y) % 8) + 0.5) / 8
    const sample = (warp ? 182 : 142) + 67 * Math.sin(Math.PI * strand) + 6 * Math.sin(tau * strand * 3)
    data.set([sample, sample, sample, 255], 4 * i)
  }
  const texture = new T.DataTexture(data, size, size)
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.repeat.set(6, 6)
  texture.generateMipmaps = true
  texture.anisotropy = 4
  texture.magFilter = T.LinearFilter
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.needsUpdate = true
  return texture
}

export function createFinishes(color: number, number: number, detailed: boolean) {
  const common = { side: T.DoubleSide, vertexColors: true }
  const weave = detailed ? carbonWeave() : null
  const carbon = new T.MeshStandardMaterial({
    ...common,
    map: weave,
    roughnessMap: weave,
    roughness: detailed ? 0.54 : 0.43,
    metalness: 0.33,
  })
  const paint = detailed
    ? new T.MeshPhysicalMaterial({
        ...common,
        roughness: 0.24,
        metalness: 0.36,
        clearcoat: 1,
        clearcoatRoughness: 0.123,
      })
    : new T.MeshStandardMaterial({ ...common, roughness: 0.25, metalness: 0.34 })
  const chrome = detailed ? new T.MeshStandardMaterial({ ...common, roughness: 0.18, metalness: 0.78 }) : carbon
  const label = new T.MeshStandardMaterial({
    ...common,
    map: atlas(number, detailed),
    roughness: 0.43,
    alphaTest: 0.4,
    polygonOffset: true,
    polygonOffsetFactor: -1.5,
    polygonOffsetUnits: -2,
  })
  const lamp = new T.MeshBasicMaterial({ ...common, color: 0x980c02, toneMapped: false })
  lamp.name = 'tail-light'
  function stamp(parts: Parts, name: keyof typeof marks, surface: Surface, columns = 1, rows = 1) {
    parts.patch([label, 0xffffff], columns, rows, surface, marks[name])
  }
  return {
    setNumber(next: number) {
      if (next === number) return
      number = next
      label.map?.dispose()
      label.map = atlas(next, detailed)
    },
    stamp,
    lamp,
    carbon,
    paint,
    chrome,
    lacquer: [paint, color] as Finish,
    black: [carbon, 0x202128] as Finish,
    dark: [carbon, 0x07080d] as Finish,
    alloy: [chrome, 0xb4b5be] as Finish,
    white: [paint, 0xf6f7ff] as Finish,
    gold: [paint, 0xffad17] as Finish,
  }
}

export type Finishes = ReturnType<typeof createFinishes>

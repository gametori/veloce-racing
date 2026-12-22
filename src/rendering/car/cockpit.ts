import * as T from 'three'
import { drivetrain } from '../../simulation/drivetrain'
import { helmetAndHalo } from './chassis'
import { type Finish, Parts, type Point } from './geometry'
import type { Finishes } from './livery'

// The dash is a single unlit surface. Refresh the small backing texture only
// when its readout changes, never for the five opponents or the chase camera.
function dashboard(parts: Parts) {
  const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null
  if (canvas) {
    canvas.width = 320
    canvas.height = 160
  }
  const c = canvas?.getContext('2d')
  const map = canvas ? new T.CanvasTexture(canvas) : null
  if (map) {
    map.colorSpace = T.SRGBColorSpace
    map.generateMipmaps = false
    map.minFilter = T.LinearFilter
  }
  const display = new T.MeshBasicMaterial({ map, toneMapped: false })
  display.name = 'instruments'
  parts.patch([display, 0xffffff], 1, 1, (u, v) => [(u - 0.5) * 0.138, v * 0.069 - 0.009, 0.019])
  let lastSpeed = -1
  let lastBrake = false
  let lastGear = -1
  return (speed: number, braking: boolean) => {
    if (!c || !map) return
    const kmh = Math.round(speed * 3.6)
    const { gear, rpm } = drivetrain(speed)
    if (lastBrake === braking && kmh === lastSpeed && gear === lastGear) return
    lastGear = gear
    lastSpeed = kmh
    lastBrake = braking
    c.fillStyle = '#05090e'
    c.fillRect(0, 0, 320, 160)
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillStyle = '#172733'
    c.fillRect(5, 36, 104, 118)
    c.fillRect(212, 36, 103, 118)
    c.fillStyle = '#b4cddd'
    c.font = 'bold 22px Arial'
    c.fillText('KM/H', 57, 59)
    c.fillText('REV %', 264, 59)
    c.font = 'bold 52px Arial'
    c.fillStyle = '#ffffff'
    c.fillText(String(kmh), 57, 116)
    c.fillStyle = '#67eaff'
    c.fillText(String(Math.round(100 * rpm)), 264, 116)
    c.fillStyle = braking ? '#e52713' : '#051218'
    c.fillRect(114, 36, 93, 118)
    c.fillStyle = '#fff'
    c.font = 'bold 112px Arial'
    c.fillText(String(gear), 160, 105)
    for (let i = 0; i < 15; i++) {
      const lit = rpm >= 0.52 + i * 0.032
      const color = i < 5 ? '#24ff72' : i < 10 ? '#ff3125' : '#61cfff'
      c.fillStyle = lit ? color : '#18292d'
      c.shadowColor = color
      c.shadowBlur = lit ? 11 : 0
      c.beginPath()
      c.arc(13 + i * 21, 16, 8, 0, Math.PI * 2)
      c.fill()
    }
    c.shadowBlur = 0
    map.needsUpdate = true
  }
}

function controls(b: Parts, f: Finishes, side: number) {
  const grip: Point[] = [
    [0.083 * side, 0.048, 0],
    [0.136 * side, 0.05, 0],
    [0.146 * side, 0, 0],
    [0.13 * side, -0.06, 0],
    [0.071 * side, -0.055, 0],
  ]
  b.tube(f.black, 0.017, ...grip)
  b.box(f.black, [0.091 * side, 0.019, 0], [0.048, 0.074, 0.026])
  b.box(f.dark, [0.116 * side, 0.004, -0.038], [0.025, 0.098, 0.012])
  const keys = side === 1 ? [0x25c8ff, 0xf91f00, 0x69eb26] : [0xffce09, 0x24ff88, 0x2887ff]
  for (const [i, color] of keys.entries()) {
    const x = side * (i === 1 ? 0.103 : 0.088)
    const y = 0.042 - 0.023 * i
    b.ellipsoid(f.dark, [x, y, 0.013], [0.012, 0.012, 0.005])
    b.ellipsoid([f.paint, color], [x, y, 0.016], [0.008, 0.008, 0.007])
  }
  for (const x of [0.023, 0.065]) {
    const at = side * x
    b.ellipsoid([f.paint, x === 0.023 ? 0xffc311 : 0x0690ee], [at, -0.037, 0.016], [0.018, 0.018, 0.002])
    b.tube(f.black, 0.014, [at, -0.037, 0.014], [at, -0.037, 0.029])
    b.ellipsoid(f.dark, [at, -0.037, 0.029], [0.014, 0.014, 0.003])
    b.tube(f.white, 0.0018, [at, -0.037, 0.033], [at + 0.007 * side, -0.027, 0.031])
    for (let i = 0; i < 11; i++) {
      const a = (i - 5) * 0.47
      b.box(f.white, [at + 0.02 * Math.sin(a), -0.037 + 0.02 * Math.cos(a), 0.015], [0.0016, 0.002, 0.001])
    }
  }
}

// Thumb, palm, reinforced knuckles and cuff move with the rim in wheel space.
function glove(b: Parts, f: Finishes, side: number, fabric: T.Material) {
  const red: Finish = [fabric, 0xd92515]
  const ivory: Finish = [fabric, 0xfff9e9]
  const x = side * 0.158
  b.tube(red, 0.043, [x, -0.015, 0.014], [x * 1.13, -0.069, 0.046], [x * 1.17, -0.082, 0.056])
  b.tube(f.dark, 0.044, [x * 1.08, -0.051, 0.034], [x * 1.15, -0.073, 0.049])
  b.tube(ivory, 0.045, [x * 1.1, -0.059, 0.04], [x * 1.12, -0.065, 0.044])
  b.ellipsoid(red, [x, 0.002, 0.012], [0.039, 0.055, 0.041])
  for (let i = 0; i < 4; i++) {
    const y = 0.036 - i * 0.019
    b.tube(i === 0 ? ivory : f.black, 0.011, [x * 1.1, y, 0.019], [x * 1.12, y, -0.015], [x * 0.9, y, -0.028])
  }
  b.ellipsoid(ivory, [x * 0.91, 0.014, 0.031], [0.024, 0.032, 0.02])
  b.tube(red, 0.015, [x * 0.96, -0.005, 0.034], [x * 0.82, 0.006, 0.032], [x * 0.79, 0.028, 0.018])
  b.tube(ivory, 0.003, [x * 1.12, 0.032, 0.039], [x * 1.13, 0.002, 0.047], [x * 1.14, -0.03, 0.048])
}

// Elbows stay low in the tub when the driver lifts a hand into a corner.
function sleeve(column: T.Group, side: number, cloth: T.Material) {
  const arm = new T.Mesh(new T.CylinderGeometry(0.042, 0.055, 1, 16), cloth)
  column.add(arm)
  const elbow = new T.Vector3(0.182 * side, -0.26, 0.1)
  const wrist = new T.Vector3()
  const up = new T.Vector3(0, 1, 0)
  return (rotation: T.Quaternion) => {
    wrist.set(0.178 * side, -0.059, 0.041).applyQuaternion(rotation)
    arm.position.lerpVectors(elbow, wrist, 0.5)
    arm.scale.y = wrist.distanceTo(elbow)
    arm.quaternion.setFromUnitVectors(up, wrist.sub(elbow).normalize())
  }
}

export function cockpitView(parent: T.Group, f: Finishes) {
  const exterior = new T.Group()
  exterior.name = 'helmet-and-halo'
  const outside = new Parts(true)
  helmetAndHalo(outside, f)
  outside.build(exterior)
  const column = new T.Group()
  column.position.set(0, 0.695, -0.431)
  column.rotation.x = -0.47
  const wheel = new T.Group()
  wheel.name = 'steering-wheel'
  const b = new Parts(true)
  const fabric = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.91 })
  const suit = new T.MeshStandardMaterial({ color: 0xc92216, roughness: 0.94 })
  const arms = [-1, 1].map((side) => sleeve(column, side, suit))
  for (const place of arms) place(wheel.quaternion)
  b.box(f.black, [0, 0, 0], [0.156, 0.135, 0.029])
  b.box(f.dark, [0, 0.024, 0.015], [0.144, 0.078, 0.006])
  for (const side of [-1, 1]) {
    controls(b, f, side)
    glove(b, f, side, fabric)
  }
  const display = dashboard(b)
  b.build(wheel, false)
  column.add(wheel)
  parent.add(exterior, column)
  return {
    setOnboard(active: boolean) {
      exterior.visible = !active
    },
    update(speed: number, steer: number, braking: boolean) {
      wheel.rotation.z = -1.1 * steer
      for (const place of arms) place(wheel.quaternion)
      if (!exterior.visible) display(speed, braking)
    },
  }
}

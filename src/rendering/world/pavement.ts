import { roadLimits, wallAt, SHOULDER_EDGE, type Surface } from '../../simulation/limits'
import { theme } from './theme'
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { activeTrack, LENGTH, sample } from '../../app/track'
import { HALF_WIDTH } from '../../simulation/track'
import { wearMap } from './wear'
import { paint, Props, quad, Random, ribbon } from './mesh'

const W = HALF_WIDTH
// Sweep the same barrier line the car can hit. Wall profiles use local
// offsets from the barrier, so signage, catch fence and footings stay together.
function atWall(sign: number) {
  return (s: number, local: number) => sample(s, sign * (wallAt(s, sign, activeTrack) + local))
}

function speckle(rng: Random, ctx: CanvasRenderingContext2D, amp: number) {
  const { width, height } = ctx.canvas
  const pixels = ctx.getImageData(0, 0, width, height)
  const data = pixels.data
  for (let i = 0; i < data.length; i += 4) {
    const value = amp * (rng.next() + rng.next() - 1)
    data[i] += value
    data[i + 1] += value
    data[i + 2] += value
  }
  ctx.putImageData(pixels, 0, 0)
}

// Fine aggregate and scattered rubber are baked once at about 8 mm per pixel.
function asphalt(rng: Random) {
  const surface = paint(2048, 2048, (ctx) => {
    ctx.fillStyle = '#606064'
    ctx.fillRect(0, 0, 2048, 2048)
    for (let i = 0; i < 5600; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(32,29,25,.035)' : 'rgba(180,165,156,.035)'
      ctx.beginPath()
      ctx.ellipse(
        rng.next() * 2048,
        rng.next() * 2048,
        rng.between(2, 60),
        rng.between(9, 115),
        rng.between(-0.4, 0.4),
        0,
        Math.PI * 2
      )
      ctx.fill()
    }
    // Slight colour shifts, open joins and sealing tar between paving runs.
    for (const x of [465, 1578]) {
      ctx.fillStyle = 'rgba(39,41,44,.072)'
      ctx.fillRect(x === 465 ? 0 : x, 0, 470, 2048)
      let dx = 0
      ctx.beginPath()
      for (let y = 0; y <= 2048; y += 8) {
        dx = 0.93 * dx + rng.between(-0.69, 0.69)
        ctx.lineTo(x + dx, y)
      }
      for (const size of [9, 3, 1]) {
        ctx.lineWidth = size
        ctx.strokeStyle = size === 9 ? '#191b211b' : '#191a1d55'
        ctx.stroke()
      }
    }
    ctx.fillStyle = '#e8e6db'
    for (const x of [7, 2019]) {
      ctx.fillRect(x, 0, 22, 2048)
      for (let i = 0; i < 1040; i++) {
        ctx.fillStyle = '#35363961'
        ctx.fillRect(x + rng.next() * 22, rng.next() * 2048, rng.between(0.45, 2), rng.between(0.5, 7))
      }
      ctx.fillStyle = '#e8e6db'
    }
    // Small rubber marbles collect off-line. Their sunlit rims help give
    // the impression of depth without adding geometry or frame-time work.
    for (let i = 0; i < 3600; i++) {
      const edge = rng.next() ** 2.5 * 501
      const x = i % 2 ? edge : 2048 - edge
      const y = rng.next() * 2048
      const w = rng.between(1.1, 4.8)
      ctx.fillStyle = '#201e1d44'
      ctx.fillRect(x + w * 0.63, y + w * 0.38, w * 1.3, w * 0.93)
      ctx.fillStyle = rng.pick(['#25272ae3', '#393737de', '#17191dc0'])
      ctx.fillRect(x, y, w, w * 1.27)
      ctx.fillStyle = '#a7a2979b'
      ctx.fillRect(x, y, w * 0.83, 0.95)
    }
    speckle(rng, ctx, 40)
  })
  surface.anisotropy = 8
  const aggregate = paint(512, 512, (ctx) => {
    ctx.fillStyle = '#888'
    ctx.fillRect(0, 0, 512, 512)
    speckle(rng, ctx, 95)
  })
  aggregate.colorSpace = THREE.NoColorSpace
  aggregate.repeat.set(8, 8)
  const material = new THREE.MeshStandardMaterial({
    map: surface,
    roughness: 1,
    roughnessMap: wearMap(activeTrack),
    metalness: 0.015,
    bumpMap: aggregate,
    bumpScale: 0.00155,
  })
  // Three reads roughness from green. Reuse the same texture fetch for
  // darkening the diffuse surface so the wear never z-fights with the guide.
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      '#include <roughnessmap_fragment>\ndiffuseColor.rgb *= texelRoughness.r;'
    )
  }
  return material
}

function shoulder(rng: Random) {
  const map = paint(512, 1024, (ctx) => {
    ctx.fillStyle = theme.runoff
    ctx.fillRect(0, 0, 512, 1024)
    ctx.fillStyle = '#e8e7de'
    ctx.fillRect(0, 0, 168, 1024)
    ctx.fillStyle = theme.kerb
    ctx.fillRect(0, 512, 168, 512)
    // Ribbed concrete with a bevel on the edge of each cast section.
    for (let i = 0; i < 1024; i += 32) {
      ctx.fillStyle = i % 512 ? 'rgba(25,17,12,.23)' : 'rgba(25,17,12,.54)'
      ctx.fillRect(0, i, 165, 5)
      ctx.fillStyle = 'rgba(255,255,255,.31)'
      ctx.fillRect(0, i + 5, 165, 2)
    }
    const shade = ctx.createLinearGradient(0, 0, 512, 0)
    shade.addColorStop(0, '#14151980')
    shade.addColorStop(0.025, '#1b1d2461')
    shade.addColorStop(0.11, '#21201b0a')
    shade.addColorStop(0.29, '#ffffff0e')
    shade.addColorStop(0.32, '#17110c54')
    shade.addColorStop(0.337, '#090c14ac')
    shade.addColorStop(0.36, '#1c121017')
    shade.addColorStop(1, '#24251925')
    ctx.fillStyle = shade
    ctx.fillRect(0, 0, 512, 1024)
    for (let i = 0; i < 1080; i++) {
      const x = rng.next() ** 2 * 480
      const y = rng.next() * 1024
      ctx.fillStyle = rng.pick(['#1c171424', '#19171738', '#43382b25'])
      ctx.fillRect(x, y, rng.between(0.6, 4), rng.between(4, 76))
    }
    for (let i = 0; i < 2240; i++) {
      const x = rng.next() * 192
      const y = rng.next() * 1024
      ctx.fillStyle = rng.pick(['#746e67a8', '#aea99cb8', '#4f515453'])
      ctx.fillRect(x, y, rng.between(0.8, 3.7), rng.between(1, 6))
    }
    speckle(rng, ctx, 46)
  })
  map.anisotropy = 8
  return new THREE.MeshStandardMaterial({ map, roughness: 0.76 })
}

function grass(rng: Random) {
  const sand = activeTrack.id === 'dunes'
  const map = paint(512, 512, (ctx) => {
    ctx.fillStyle = theme.verge[0]
    ctx.fillRect(0, 0, 512, 512)
    ctx.fillStyle = theme.verge[1]
    ctx.fillRect(0, 0, 512, 256)
    for (let i = 0; i < 340; i++) {
      const x = rng.next() * 512,
        y = rng.next() * 512,
        size = rng.between(9, 86)
      const patch = ctx.createRadialGradient(x, y, 0, x, y, size)
      patch.addColorStop(0, i % 2 ? '#282a1828' : '#e2b3651f')
      patch.addColorStop(1, 'transparent')
      ctx.fillStyle = patch
      ctx.fillRect(x - size, y - size, size * 2, size * 2)
    }
    if (sand) {
      ctx.strokeStyle = '#ffe9c533'
      for (let i = 0; i < 512; i += 8) {
        ctx.beginPath()
        for (let x = 0; x <= 512; x += 8) ctx.lineTo(x, i + 3 * Math.sin((x * Math.PI) / 128 + i * 0.034))
        ctx.stroke()
      }
    } else {
      // Clumps of differently oriented grass blades break up the mowing stripes.
      for (let i = 0; i < 380; i++) {
        const x = rng.next() * 512,
          y = rng.next() * 512
        const lean = rng.between(-3, 3)
        ctx.beginPath()
        for (let j = 0; j < 102; j++) {
          const u = x + rng.between(-30, 30),
            v = y + rng.between(-27, 27)
          ctx.moveTo(u, v)
          ctx.lineTo(u + lean, v + rng.between(1, 6))
        }
        ctx.strokeStyle = rng.pick(['#b8cb6f71', '#312f206b', '#424d1f82', '#e2bb664b'])
        ctx.stroke()
      }
    }
    speckle(rng, ctx, sand ? 42 : 62)
  })
  map.repeat.set(2, 2)
  return new THREE.MeshLambertMaterial({ map, vertexColors: true })
}

function gravelTrap(rng: Random) {
  const map = paint(512, 512, (ctx) => {
    ctx.fillStyle = '#ac8967'
    ctx.fillRect(0, 0, 512, 512)
    // Dark seams and uneven facets approximate a bed of raked aggregate.
    for (let i = 0; i < 27000; i++) {
      const x = rng.next() * 512,
        y = rng.next() * 512
      const r = rng.between(0.71, 3.18)
      ctx.fillStyle = '#392b246a'
      ctx.fillRect(x + 0.73, y + 0.91, 2 * r, 1.59 * r)
      ctx.fillStyle = rng.pick(['#7f6450', '#cfab82', '#b58e68', '#d3bf9f', '#e4c290', '#af9a86'])
      ctx.beginPath()
      ctx.ellipse(x + r, y + 0.64 * r, r, 0.86 * r, rng.next() * Math.PI, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#fff1c664'
      ctx.fillRect(x + 0.52 * r, y, 0.92 * r, 0.72)
    }
    for (let x = 0; x < 512; x += 16) {
      ctx.fillStyle = '#46352449'
      ctx.fillRect(x, 0, 4, 512)
      ctx.fillStyle = '#fffce626'
      ctx.fillRect(x + 5, 0, 5, 512)
    }
    speckle(rng, ctx, 42)
  })
  map.anisotropy = 8
  map.repeat.set(2, 2)
  return new THREE.MeshLambertMaterial({ map, vertexColors: true })
}

// A hatched escape road across the inside of the chicane. This pavement is
// intentionally passable and visually distinct from the legal driving line.
function escapeRoad(rng: Random) {
  const map = paint(512, 512, (ctx) => {
    ctx.fillStyle = '#41444c'
    ctx.fillRect(0, 0, 512, 512)
    for (let i = -512; i < 1024; i += 256) {
      ctx.beginPath()
      ctx.moveTo(i, 0)
      ctx.lineTo(i + 512, 512)
      ctx.strokeStyle = theme.runoff
      ctx.lineWidth = 95
      ctx.stroke()
      ctx.strokeStyle = '#dfdfd6'
      ctx.lineWidth = 9
      ctx.stroke()
    }
    speckle(rng, ctx, 54)
  })
  return new THREE.MeshLambertMaterial({ map, vertexColors: true })
}

function runoff(sign: number, size: number) {
  // The dark contact at the wall belongs to the edge of the mesh, not a
  // repeating texture. Keep the track geometry and collision widths identical.
  const profile: Parameters<typeof ribbon>[4] = [
    [0, 0.001, 0],
    [0.09, 0, 0.09],
    [0.91, -0.022, 0.91],
    [1, -0.025, 1],
  ]
  if (sign < 0) profile.reverse()
  const path = (s: number, fraction: number) => {
    const width = wallAt(s, sign, activeTrack) + 0.18 - SHOULDER_EDGE
    return sample(s, sign * (SHOULDER_EDGE + fraction * width))
  }
  const geo = ribbon(0, LENGTH, 2, path, profile, size)
  const uv = geo.attributes.uv
  const columns = profile.length
  const rows = uv.count / columns - 1
  const colors = []
  const surfaces: Surface[] = ['grass', 'gravel', 'asphalt']
  const stride = (columns - 1) * 6
  let last = -1
  for (let row = 0; row <= rows; row++) {
    const s = (row * LENGTH) / rows
    const limits = roadLimits(s, activeTrack)
    const width = sign > 0 ? limits.right : limits.left
    for (let col = 0; col < columns; col++) {
      const fraction = profile[col][0]
      uv.setX(row * columns + col, (fraction * (width - SHOULDER_EDGE + 0.18)) / size)
      const occlusion = fraction === 0 ? 0.84 : fraction === 1 ? 0.46 : 1
      const tone = occlusion * (0.94 + 0.04 * Math.sin(s * 0.43) + 0.05 * Math.cos(s * 0.223 + fraction * 4))
      colors.push(tone, tone, tone)
    }
    if (row === rows) break
    const type = surfaces.indexOf(sign > 0 ? limits.rightSurface : limits.leftSurface)
    if (type !== last) {
      geo.addGroup(row * stride, stride, type)
      last = type
    } else geo.groups[geo.groups.length - 1].count += stride
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  return geo
}

function fenceMap() {
  const chain = paint(256, 256, (ctx) => {
    ctx.strokeStyle = 'rgba(45,52,53,.86)'
    ctx.lineWidth = 1.35
    ctx.beginPath()
    for (let x = -256; x < 512; x += 12) {
      ctx.moveTo(x, 0)
      ctx.lineTo(x + 256, 256)
      ctx.moveTo(x, 0)
      ctx.lineTo(x - 256, 256)
    }
    ctx.stroke()
    ctx.fillStyle = '#353a3c'
    for (const y of [1, 84, 168, 254]) ctx.fillRect(0, y, 256, 1.5)
    ctx.fillRect(0, 0, 5, 256)
    ctx.fillStyle = '#94999b'
    ctx.fillRect(5, 0, 2, 256)
  })
  chain.rotation = Math.PI / 2
  return new THREE.MeshLambertMaterial({
    map: chain,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
  })
}

export function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, w: number, h: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.font = 'italic 1000 110px Arial, sans-serif'
  ctx.scale(w / ctx.measureText(text).width, h / 80)
  ctx.fillText(text, 0, 0)
  ctx.restore()
}

function wallMap(rng: Random) {
  return paint(4096, 512, (ctx) => {
    const ads = [
      ['#ededeb', '#181d27', 'VELOCE'],
      ['#ec2025', '#ffffff', 'VELOCE'],
      ['#111e28', '#f3f6fe', theme.barrier[0]],
      ['#111e28', '#f3f6fe', theme.barrier[0]],
      [theme.ad, '#fde094', theme.barrier[1]],
      [theme.ad, '#fde094', theme.barrier[1]],
      ['#f7ba26', '#9d1e17', theme.barrier[2]],
      ['#f7ba26', '#9d1e17', theme.barrier[2]],
    ]
    ads.forEach(([bg, fg, name], i) => {
      ctx.fillStyle = bg
      ctx.fillRect(512 * i, 0, 512, 128)
      ctx.fillStyle = fg
      label(ctx, name, 512 * i + 256, 69, 335, 63)
      ctx.fillStyle = 'rgba(14,14,14,.35)'
      ctx.fillRect(512 * i, 0, 3, 128)
    })
    // Neutral concrete, tyre stacks and a dark charcoal treatment in the pit lane.
    ctx.fillStyle = '#999b99'
    ctx.fillRect(0, 128, 4096, 128)
    ctx.fillStyle = '#1c2228'
    ctx.fillRect(0, 384, 4096, 128)
    ctx.fillStyle = '#bdbfc2'
    ctx.fillRect(0, 391, 4096, 5)
    ctx.fillStyle = theme.stripe
    ctx.fillRect(0, 456, 4096, 16)
    for (let i = 0; i < 32; i++) {
      ctx.fillStyle = (i >> 2) % 2 ? '#dedacf' : '#b91f1f'
      ctx.fillRect(i * 128, 256, 128, 128)
      ctx.fillStyle = 'rgba(16,15,13,.35)'
      ctx.fillRect(i * 128, 256, 4, 128)
      for (const row of [1, 3]) {
        ctx.fillRect(i * 128, row * 128, 2, 128)
        for (const x of [7, 121]) for (const y of [19, 109]) ctx.fillRect(i * 128 + x, row * 128 + y, 3, 3)
      }
    }
    for (let row = 0; row < 4; row++) {
      const y = row * 128
      const shade = ctx.createLinearGradient(0, y, 0, y + 128)
      shade.addColorStop(0, 'rgba(238,237,229,.6)')
      shade.addColorStop(0.04, 'rgba(10,10,10,.08)')
      shade.addColorStop(0.74, 'rgba(10,10,10,.02)')
      shade.addColorStop(1, 'rgba(10,10,10,.55)')
      ctx.fillStyle = shade
      ctx.fillRect(0, y, 4096, 128)
    }
    speckle(rng, ctx, 16)
  })
}

function barriers(sign: number) {
  const segments = []
  for (let start = -52; start < LENGTH - 52; start += 52) {
    const end = Math.min(LENGTH - 52, start + 52)
    const curvature = sample((start + end) * 0.5).curvature
    const pit = start >= -52 && start <= 0 && sign === 1
    const turn = sign * curvature < -0.009
    const zone = (Math.floor((start + 390) / 104) + sign) % 4
    const row = pit ? 3 : turn ? 2 : zone === 1 ? 1 : zone === 2 ? 3 : 0
    const bottom = 1 - (row + 0.976) / 4
    const top = 1 - (row + 0.024) / 4
    const x = 0
    const geo = ribbon(
      start,
      end,
      2,
      atWall(sign),
      sign > 0
        ? [
            [x, -0.05, 0],
            [x, 1.1, 0],
          ]
        : [
            [x, 1.1, 0],
            [x, -0.05, 0],
          ],
      52
    )
    const uv = geo.attributes.uv
    for (let i = 0; i < uv.count; i++) {
      const base = sign > 0 ? i % 2 === 0 : i % 2 !== 0
      uv.setXY(i, sign > 0 ? 1 - uv.getY(i) : uv.getY(i), base ? bottom : top)
    }
    segments.push(geo)
  }
  return mergeGeometries(segments)
}

function grid(rng: Random, props: Props) {
  const white = 0xe8e6d9
  const checker = paint(256, 256, (ctx) => {
    ctx.fillStyle = '#eeeae2'
    ctx.fillRect(0, 0, 256, 256)
    ctx.fillStyle = '#212329'
    ctx.fillRect(0, 0, 128, 128)
    ctx.fillRect(128, 128, 128, 128)
    speckle(rng, ctx, 30)
  })
  checker.repeat.set(18, 1)
  props.add(
    quad,
    new THREE.MeshLambertMaterial({ map: checker }),
    0xffffff,
    0,
    0.008,
    4,
    16,
    0.88,
    1,
    0,
    -Math.PI / 2,
    0,
    false
  )
  for (let i = -10; i <= 5; i++) {
    const x = i === 0 ? 0 : Math.abs(i) % 2 ? -2.5 : 2.5
    const z = -i * 10 - 2.94
    props.box(white, x, 0.005, z, 3.18, 0.007, 0.133)
    for (const side of [-1, 1]) props.box(white, x + side * 1.54, 0.005, z + 0.76, 0.102, 0.007, 1.58)
    props.box(0xffbb18, x, 0.005, z + 0.95, 1.31, 0.007, 0.078)
  }
}

export function pavement(scene: THREE.Scene, props: Props) {
  const rng = new Random(418)
  const surface = asphalt(rng)
  const kerb = shoulder(rng)
  const verges = [grass(rng), gravelTrap(rng), escapeRoad(rng)]
  const fence = fenceMap()
  const ads = new THREE.MeshLambertMaterial({ map: wallMap(rng) })
  const panel = new THREE.MeshLambertMaterial({ color: 0xaca9a2 })
  function add(geo: THREE.BufferGeometry, material: THREE.Material | THREE.Material[]) {
    const mesh = new THREE.Mesh(geo, material)
    mesh.receiveShadow = true
    scene.add(mesh)
  }
  const tiles = (m: number) => LENGTH / Math.round(LENGTH / m)
  // Identical row spacing on adjoining strips prevents slivers on the hairpins.
  const strip = (profile: Parameters<typeof ribbon>[4], m = 1) => ribbon(0, LENGTH, 2, sample, profile, tiles(m))
  const road = strip(
    [
      [-W, 0, 0],
      [W, 0, 1],
    ],
    16
  )
  const lapUV = road.attributes.uv.clone()
  const tileCount = Math.round(LENGTH / 16)
  for (let i = 0; i < lapUV.count; i++) lapUV.setY(i, lapUV.getY(i) / tileCount)
  road.setAttribute('uv1', lapUV)
  add(road, surface)
  for (const sign of [-1, 1]) {
    const edge = (shape: Parameters<typeof ribbon>[4], m: number) => {
      if (sign < 0) shape.reverse()
      return strip(
        shape.map(([x, y, u]) => [sign * x, y, u]),
        m
      )
    }
    add(
      edge(
        [
          [W, 0, 0.002],
          [W + 0.17, 0.048, 0.047],
          [W + 1.12, 0.077, 0.31],
          [W + 1.24, 0.013, 0.342],
          [SHOULDER_EDGE, 0.001, 0.998],
        ],
        6
      ),
      kerb
    )
    add(runoff(sign, 8), verges)
    add(barriers(sign), ads)
    const cap: Parameters<typeof ribbon>[4] = [
      [0, 1.1, 0],
      [0.45, 1.1, 0.5],
      [0.45, -0.25, 1],
    ]
    if (sign < 0) cap.reverse()
    add(ribbon(0, LENGTH, 2, atWall(sign), cap, 1), panel)
    // Leave low barriers open to views along the waterfront.
    const start = sign > 0 ? 116 : 0,
      end = sign > 0 ? LENGTH - 134 : LENGTH
    const posts: Parameters<typeof ribbon>[4] = [
      [0.08, 1.06, 0],
      [0.08, 3.54, 0.82],
      [-0.22, 4, 0.999],
    ]
    if (sign < 0) posts.reverse()
    const fenceGeo = ribbon(start, end, 2, atWall(sign), posts, 3.48)
    add(fenceGeo, fence)
  }
  grid(rng, props)
}

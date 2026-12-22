import { type Parts, type Point, type Surface } from './geometry'
import type { Finishes } from './livery'

export function chassis(b: Parts, f: Finishes) {
  const nose = b.body(
    f.lacquer,
    [
      [-2.861, 0.046, 0.131, 0.186],
      [-2.79, 0.116, 0.117, 0.217],
      [-2.551, 0.133, 0.153, 0.276],
      [-2.078, 0.148, 0.211, 0.404],
      [-1.69, 0.176, 0.246, 0.529],
      [-1.436, 0.234, 0.22, 0.584],
      [-1.055, 0.31, 0.14, 0.611],
      [-0.659, 0.342, 0.104, 0.656],
      [-0.43, 0.356, 0.096, 0.613],
      [0.123, 0.374, 0.082, 0.586],
      [0.398, 0.409, 0.089, 0.704],
      [0.968, 0.384, 0.105, 0.499],
      [1.526, 0.215, 0.112, 0.363],
      [1.957, 0.152, 0.176, 0.316],
      [2.282, 0.122, 0.212, 0.288],
    ],
    0.62
  )
  const bonnet: Surface = (u, v) => nose(Math.PI / 2 + (u - 0.5) * 1.264, v)
  f.stamp(b, 'number', (u, v) => bonnet(u, 3.838 + v * 1.59), 18, 18)
  f.stamp(b, 'logotype', (u, v) => bonnet(u, 5.535 + v * 0.495), 16, 6)
  f.stamp(b, 'alta', (u, v) => bonnet(u, 2.161 + v * 0.535), 14, 6)
  f.stamp(b, 'flag', (u, v) => bonnet(0.24 + 0.52 * u, 1.332 + v * 0.46), 12, 5)
  for (const side of [-1, 1]) {
    const shoulder = (a: number, t: number) => nose(side > 0 ? a : Math.PI - a, t)
    b.patch(f.dark, 12, 54, (u, v) => shoulder(-1.57 + u * (0.99 + 0.522 * Math.sin(Math.PI * v)), 1 + v * 7))
    b.patch(f.white, 3, 42, (u, v) => shoulder(0.395 + 0.152 * u + 0.271 * v, 1.522 + 6.06 * v))
    b.patch(f.gold, 1, 42, (u, v) => shoulder(0.32 + 0.037 * u + 0.271 * v, 1.522 + 6.06 * v))
    f.stamp(b, 'team', (u, v) => shoulder(0.012 + 0.473 * v, 5.828 - side * (u - 0.5) * 2.16), 24, 5)
    if (b.detailed) {
      for (const station of [4.93, 6.62]) {
        b.tube(f.dark, 0.002, ...Array.from({ length: 9 }, (_, i) => shoulder((i * Math.PI) / 16, station)))
      }
    }
    sidePod(b, f, side)
  }
  engineCover(b, f)
  cockpit(b, f)
}

function sidePod(b: Parts, f: Finishes, side: number) {
  const pod = b.body(
    f.lacquer,
    [
      [-0.426, 0.182, 0.318, 0.558, 0.5],
      [-0.363, 0.252, 0.274, 0.571, 0.519],
      [-0.11, 0.286, 0.196, 0.544, 0.519],
      [0.232, 0.297, 0.137, 0.49, 0.491],
      [0.572, 0.316, 0.097, 0.418, 0.444],
      [0.969, 0.291, 0.078, 0.33, 0.36],
      [1.302, 0.243, 0.094, 0.314, 0.287],
      [1.554, 0.163, 0.129, 0.255, 0.188],
    ],
    0.69,
    side
  )
  b.body(
    f.dark,
    [
      [-0.431, 0.161, 0.344, 0.535, 0.486],
      [-0.412, 0.184, 0.331, 0.545, 0.499],
    ],
    0.58,
    side
  )
  b.body(
    f.black,
    [
      [-0.519, 0.165, 0.309, 0.328, 0.515],
      [-0.415, 0.218, 0.312, 0.354, 0.513],
      [-0.285, 0.224, 0.316, 0.341, 0.51],
    ],
    0.571,
    side
  )
  b.patch(f.black, 12, 48, (u, v) => pod(-1.51 + u * (0.832 + 0.223 * Math.cos(v * 5)), v * 6.9))
  b.patch(f.white, 16, 8, (u, v) => pod(-0.6 + u * 1.869, 4.819 + 0.56 * v + 0.764 * u))
  b.patch(f.gold, 16, 2, (u, v) => pod(-0.6 + u * 1.869, 4.63 + 0.109 * v + 0.764 * u))
  f.stamp(b, 'logotype', (u, v) => pod(-0.259 + 0.77 * v, 3.11 - side * (u - 0.5) * 2.988), 30, 9)
  f.stamp(b, 'orbit', (u, v) => pod(0.76 + v * 0.689, 2.733 - side * (u - 0.5) * 1.76), 16, 9)
  if (b.detailed) {
    for (let j = 0; j < 9; j++) {
      b.patch(f.dark, 6, 2, (u, v) => pod(1.483 + u * 0.765, 2.944 + j * 0.215 + 0.122 * v + u * 0.42))
    }
  }
}

function engineCover(b: Parts, f: Finishes) {
  const cover = b.body(
    f.lacquer,
    [
      [0.229, 0.134, 0.647, 1.077],
      [0.293, 0.178, 0.538, 1.119],
      [0.46, 0.222, 0.4, 1.078],
      [0.746, 0.257, 0.26, 0.921],
      [1.153, 0.213, 0.217, 0.731],
      [1.555, 0.152, 0.266, 0.574],
      [1.993, 0.101, 0.313, 0.476],
      [2.14, 0.082, 0.336, 0.458],
    ],
    0.95
  )
  b.body(
    f.dark,
    [
      [0.224, 0.113, 0.827, 1.057],
      [0.243, 0.124, 0.8, 1.056],
    ],
    0.742
  )
  b.body(
    f.lacquer,
    [
      [0.346, 0.012, 0.719, 1.11],
      [0.711, 0.014, 0.643, 1.008],
      [1.342, 0.013, 0.442, 0.796],
      [1.683, 0.008, 0.39, 0.622],
    ],
    0.54
  )
  for (const side of [-1, 1]) {
    const panel = (a: number, t: number) => cover(side > 0 ? a : Math.PI - a, t)
    f.stamp(b, 'number', (u, v) => panel(-0.117 + v * 1.008, 3.12 - side * (u - 0.5) * 0.996), 12, 12)
    b.patch(f.black, 8, 24, (u, v) => panel(-0.804 + 0.731 * u + 0.33 * v, 3.9 + 3.1 * v))
    b.patch(f.white, 3, 24, (u, v) => panel(-0.012 + 0.143 * u + 0.471 * v, 3.97 + 2.95 * v))
  }
  b.box(f.black, [0, 1.157, 0.341], [0.208, 0.043, 0.072])
  b.box(f.gold, [0, 1.178, 0.335], [0.206, 0.009, 0.076])
  b.box(f.black, [0, 1.126, 0.342], [0.035, 0.075, 0.03])
  b.tube(f.alloy, 0.069, [0, 0.401, 1.97], [0, 0.426, 2.231])
  b.ellipsoid(f.dark, [0, 0.426, 2.23], [0.063, 0.063, 0.003])
}

function cockpit(b: Parts, f: Finishes) {
  b.ellipsoid(f.black, [0, 0.546, -0.119], [0.311, 0.089, 0.471])
  b.ellipsoid(f.dark, [0, 0.566, -0.134], [0.254, 0.061, 0.396])
  b.ellipsoid(f.lacquer, [0, 0.654, -0.073], [0.203, 0.058, 0.163])
  for (const side of [-1, 1]) {
    b.tube(f.black, 0.013, [0.274 * side, 0.58, -0.55], [0.539 * side, 0.648, -0.717])
    b.tube(f.black, 0.012, [0.644 * side, 0.519, -0.375], [0.57 * side, 0.643, -0.688])
    b.ellipsoid(f.lacquer, [0.555 * side, 0.656, -0.712], [0.108, 0.047, 0.057])
    b.ellipsoid(f.black, [0.555 * side, 0.655, -0.674], [0.1, 0.041, 0.025])
    b.ellipsoid(f.alloy, [0.555 * side, 0.655, -0.664], [0.092, 0.032, 0.016])
    b.ellipsoid(f.black, [0.213 * side, 0.681, -0.019], [0.058, 0.068, 0.267])
    if (b.detailed) {
      const rail: Point[] = [
        [0.305 * side, 0.576, 0.123],
        [0.276 * side, 0.64, -0.274],
        [0.242 * side, 0.648, -0.542],
        [0.157 * side, 0.654, -0.635],
      ]
      b.tube(f.lacquer, 0.039, ...rail)
      b.tube(f.white, 0.004, ...rail.map(([x, y, z]): Point => [x, y + 0.039, z]))
      b.tube(f.black, 0.023, [0.231 * side, 0.657, -0.212], [0.216 * side, 0.648, -0.535], [0, 0.652, -0.659])
      for (const z of [-0.349, -0.498]) {
        b.ellipsoid(f.alloy, [(0.294 + z * 0.11) * side, 0.687, z], [0.007, 0.004, 0.007])
      }
    }
  }
  if (!b.detailed) {
    b.box(f.dark, [0, 0.675, -0.389], [0.237, 0.115, 0.049], -0.244)
    helmetAndHalo(b, f)
  }
}

export function helmetAndHalo(b: Parts, f: Finishes) {
  const arm: Point[] = [
    [0.205, 0.915, -0.477],
    [0.291, 0.891, -0.26],
    [0.313, 0.85, 0.039],
    [0.304, 0.684, 0.265],
  ]
  const halo: Point[] = [...arm.map(([x, y, z]): Point => [-x, y, z]).reverse(), [0, 0.909, -0.549], ...arm]
  b.tube(f.black, 0.031, ...halo)
  b.tube(f.lacquer, 0.014, ...halo.map(([x, y, z]): Point => [x, y + 0.026, z]))
  b.tube(f.black, 0.023, [0, 0.628, -0.625], [0, 0.862, -0.573], [0, 0.917, -0.541])
  const helmet: Point = [0, 0.806, -0.112]
  b.ellipsoid(f.white, helmet, [0.143, 0.154, 0.162])
  for (const [low, high, color] of [
    [-0.051, 0.096, 0x10336a],
    [0.096, 0.385, 0xffa308],
    [0.43, 0.532, 0xfb3503],
  ]) {
    b.patch([f.paint, color], 32, 5, (u, v) => {
      const a = u * Math.PI * 2
      const h = low + (high - low) * v
      return [
        0.145 * Math.cos(a) * Math.cos(h),
        0.806 + 0.156 * Math.sin(h),
        -0.112 + 0.164 * Math.sin(a) * Math.cos(h),
      ]
    })
  }
  b.patch([f.chrome, 0x284573], 26, 8, (u, v) => {
    const a = (u - 0.5) * 2.761
    const h = (v - 0.49) * 0.521
    return [
      0.151 * Math.sin(a) * Math.cos(h),
      0.802 + 0.16 * Math.sin(h),
      -0.112 - 0.177 * Math.cos(a) * Math.cos(h),
    ]
  })
}

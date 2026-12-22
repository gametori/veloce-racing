import { type Parts, type Point, type Surface } from './geometry'
import type { Finishes } from './livery'

export function frontWing(b: Parts, f: Finishes) {
  for (const side of [-1, 1]) {
    for (let blade = 0; blade < 4; blade++) {
      const foil: Surface = (u, v) => {
        const x = u * 0.967
        const y = 0.093 + 0.018 * x + 0.029 * Math.sin(x * 6.5)
        const height = 0.025 + 0.04 * Math.sin(x * 2.4)
        const z = -2.91 + 0.23 * x ** 1.63
        return [
          side * x,
          y + (blade + v) * height - 0.021 * Math.sin(v * 3.14),
          z + (blade ? 0.206 + 0.092 * (blade - 1) + v * 0.115 : 0.239 * v),
        ]
      }
      b.patch(blade === 0 || blade === 2 ? f.black : f.lacquer, b.detailed ? 32 : 12, 5, foil)
      if (b.detailed) {
        const edge = Array.from({ length: 9 }, (_, i) => foil(i / 8, 0))
        b.tube(blade === 3 ? f.white : f.dark, blade === 0 ? 0.012 : 0.005, ...edge)
        if (blade === 3) {
          f.stamp(b, 'logotype', (u, v) => foil(0.5 - side * (u - 0.5) * 0.635, v), 20, 6)
        }
        if (blade === 1) {
          f.stamp(b, 'alta', (u, v) => foil(0.57 - side * (u - 0.5) * 0.42, v), 12, 6)
        }
        for (const x of [0.174, 0.834, 0.931]) {
          b.tube(f.black, 0.005, foil(x, 0), foil(x, 1))
        }
      }
    }
    b.body(
      f.lacquer,
      [
        [-2.69, 0.009, 0.101, 0.179, 0.956],
        [-2.59, 0.012, 0.076, 0.294, 0.957],
        [-2.38, 0.012, 0.078, 0.344, 0.967],
        [-2.217, 0.01, 0.104, 0.328, 0.98],
      ],
      0.52,
      side
    )
    b.box(f.black, [side * 0.953, 0.089, -2.43], [0.086, 0.019, 0.42], -0.052)
    f.stamp(b, 'orbit', (u, v) => [
      side * (0.979 - side * 0.02 * (u - 0.5)),
      0.173 + 0.103 * v,
      -2.422 - side * (u - 0.5) * 0.345,
    ])
  }
}

export function rearWing(b: Parts, f: Finishes) {
  for (const side of [-1, 1]) {
    const x = 0.59 * side
    b.tube(
      f.black,
      0.026,
      [0.091 * side, 0.347, 2.18],
      [0.091 * side, 0.659, 2.315],
      [0.091 * side, 0.832, 2.19],
      [0.09 * side, 0.864, 2.084]
    )
    b.body(
      f.lacquer,
      [
        [1.977, 0.008, 0.721, 0.753, 0.575],
        [2.105, 0.018, 0.637, 0.892, 0.585],
        [2.278, 0.019, 0.526, 0.932, 0.595],
        [2.486, 0.013, 0.507, 0.946, 0.598],
      ],
      0.62,
      side
    )
    f.stamp(b, 'number', (u, v) => [side * 0.617, 0.641 + v * 0.261, 2.311 - side * (u - 0.5) * 0.274])
    b.box(f.dark, [x, 0.638, 2.482], [0.047, 0.196, 0.025])
    if (b.detailed) {
      for (let j = 0; j < 7; j++) {
        b.box([f.lamp, 0xffffff], [x, 0.568 + 0.023 * j, 2.497], [0.024, 0.016, 0.008])
      }
      for (const y of [0.757, 0.889]) {
        b.tube(f.alloy, 0.009, [x, y, 2.485], [x, y, 2.498])
      }
      b.tube(f.gold, 0.005, [x, 0.869, 2.093], [x, 0.924, 2.294], [x, 0.946, 2.482])
      b.tube(f.alloy, 0.011, [0.094 * side, 0.592, 2.305], [0.095 * side, 0.631, 2.314])
    } else {
      b.box([f.lamp, 0xffffff], [x, 0.638, 2.497], [0.024, 0.157, 0.008])
    }
  }
  for (const upper of [false, true]) {
    const surface: Surface = (u, v) => {
      const edge = (2 * u - 1) ** 6
      const x = (0.6 - 0.028 * edge * (1 - v)) * (2 * u - 1)
      const y = (upper ? 0.845 : 0.759) + v * 0.123 - 0.036 * Math.sin(Math.PI * v) - 0.105 * edge
      return [x, y, (upper ? 2.27 : 2.028) + v * (upper ? 0.228 : 0.288)]
    }
    b.patch(upper ? f.lacquer : f.black, 32, 8, surface)
    if (upper) {
      const lip = Array.from({ length: 11 }, (_, i) => surface(i / 10, 1))
      b.tube(f.black, 0.012, ...lip)
    }
  }
  // A sloping carbon face for a lettered rear flap, readable from the chase camera.
  const flap: Surface = (u, v) => [
    (u - 0.5) * 1.167,
    0.772 + 0.195 * v - 0.076 * (2 * u - 1) ** 6,
    2.378 + 0.12 * v,
  ]
  b.patch(f.black, 36, 1, flap)
  f.stamp(b, 'veloce', (u, v) => flap(0.062 + u * 0.876, 0.135 + v * 0.79), 36, 1)
  b.ellipsoid(f.black, [0, 0.912, 2.217], [0.031, 0.049, 0.225])
  b.tube(f.black, 0.014, [0, 0.924, 2.17], [0, 0.986, 2.353], [0, 0.975, 2.478])
  b.patch(f.black, 16, 4, (u, v) => [
    (u - 0.5) * 1.154,
    0.37 + 0.141 * v + 0.072 * (2 * u - 1) ** 2,
    2.081 + v * 0.335,
  ])
  // Flared beam wing, with a rolled trailing edge above the diffuser.
  const lower: Surface = (u, v) => [
    (u - 0.5) * 1.142,
    0.303 + 0.088 * v + 0.089 * (2 * u - 1) ** 4 - 0.019 * Math.sin(v * Math.PI),
    2.203 + 0.211 * v,
  ]
  b.patch(f.dark, 20, 4, lower)
  b.tube(f.black, 0.009, ...Array.from({ length: 9 }, (_, i) => lower(i / 8, 1)))
}

export function floor(b: Parts, f: Finishes) {
  b.body(
    f.black,
    [
      [-1.28, 0.305, 0.046, 0.096],
      [-1.056, 0.567, 0.043, 0.123],
      [-0.924, 0.794, 0.046, 0.136],
      [-0.727, 0.804, 0.047, 0.077],
      [0.864, 0.8, 0.048, 0.079],
      [1.432, 0.745, 0.058, 0.095],
      [1.524, 0.56, 0.073, 0.119],
      [2.04, 0.53, 0.13, 0.181],
      [2.434, 0.542, 0.241, 0.28],
    ],
    0.26
  )
  for (const side of [-1, 1]) {
    const edge: Point[] = [
      [side * 0.804, 0.112, -0.959],
      [side * 0.815, 0.087, -0.69],
      [side * 0.816, 0.081, 0.974],
      [side * 0.766, 0.113, 1.409],
    ]
    b.tube(f.black, 0.012, ...edge)
    b.tube(f.lacquer, 0.005, [side * 0.812, 0.09, -0.726], [side * 0.811, 0.091, 0.988])
    for (let i = 0; i < 4; i++) {
      const x = (0.101 + 0.144 * i) * side
      b.patch(f.dark, 1, 6, (u, v) => [
        x * (1 + 0.036 * v),
        0.067 + v ** 2 * 0.058 + u * 0.151,
        1.985 + v * 0.457,
      ])
      b.tube(f.black, 0.008, [x * 1.036, 0.119, 2.442], [x * 1.036, 0.267, 2.442])
      if (b.detailed) {
        b.tube(f.black, 0.009, [x, 0.074, 1.991], [x * 1.021, 0.079, 2.194], [x * 1.036, 0.119, 2.442])
      }
    }
    b.tube(f.black, 0.012, [side * 0.069, 0.265, 2.435], [side * 0.537, 0.265, 2.435])
    b.tube(f.lacquer, 0.005, [side * 0.073, 0.276, 2.438], [side * 0.533, 0.276, 2.438])
    for (let i = 0; i < 3; i++) {
      b.patch(f.black, 1, 4, (u, v) => [
        side * (0.398 + i * 0.115 + 0.15 * v),
        0.071 + (0.087 - 0.059 * v) * u,
        -0.986 + 0.267 * v,
      ])
    }
  }
  b.box(f.dark, [0, 0.086, 0.331], [0.676, 0.073, 2.081])
  b.box(f.black, [0, 0.276, 2.415], [0.137, 0.198, 0.053])
  if (b.detailed) {
    for (let j = 0; j < 6; j++) {
      for (let i = -2; i <= 2; i++) {
        b.box([f.lamp, 0xffffff], [i * 0.021, 0.21 + j * 0.026, 2.445], [0.016, 0.019, 0.008])
      }
    }
  } else b.box([f.lamp, 0xffffff], [0, 0.27, 2.445], [0.091, 0.129, 0.008])
}

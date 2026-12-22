import * as T from 'three'

const period = 1 / 22

// Viewed from behind the driver, local +X projects left in a rear-facing
// camera. Reverse U on the glass to preserve the driver's left and right.
// The two crops overlap so a car directly behind stays visible on both sides.
function mirror(side: number, material: T.MeshBasicMaterial) {
  const geometry = new T.CircleGeometry(1, 48)
  const uv = geometry.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) {
    uv.setX(i, 0.5 - side * 0.19 - (uv.getX(i) - 0.5) * 0.62)
  }
  geometry.scale(0.087, 0.029, 1)
  const glass = new T.Mesh(geometry, material)
  glass.name = side < 0 ? 'mirror-left' : 'mirror-right'
  // Offset towards the eye along the sightline to sit on the silver housing.
  glass.position.set(0.537 * side, 0.664, -0.642)
  return glass
}

export function createMirrors(scene: T.Scene, root: T.Group) {
  const target = new T.WebGLRenderTarget(448, 96, { type: T.HalfFloatType })
  const camera = new T.PerspectiveCamera(19, target.width / target.height, 0.1, 2000)
  const material = new T.MeshBasicMaterial({ map: target.texture, color: 0xe2eff9 })
  const pair = new T.Group()
  pair.name = 'rear-view'
  pair.visible = false
  pair.add(mirror(-1, material), mirror(1, material))
  const chassis = root.getObjectByName('chassis') ?? root
  chassis.add(pair)
  let next = 0
  return (renderer: T.WebGLRenderer, active: boolean, t: number) => {
    if (!active) {
      pair.visible = false
      return
    }
    if (pair.visible && t < next && next - t <= period) return
    next = pair.visible && t >= next && t - next < period ? next + period : t + period
    pair.visible = true
    root.localToWorld(camera.position.set(0, 1, -0.65))
    root.getWorldQuaternion(camera.quaternion)
    camera.rotateY(Math.PI)
    camera.rotateX(-0.05)
    const previous = renderer.getRenderTarget()
    const shadow = renderer.shadowMap
    const { autoUpdate, needsUpdate } = shadow
    const visible = root.visible
    try {
      // Hide the player and both sampled surfaces. Reuse the main view's
      // shadow map without consuming a pending refresh requested for it.
      root.visible = false
      shadow.autoUpdate = false
      shadow.needsUpdate = false
      renderer.setRenderTarget(target)
      renderer.render(scene, camera)
    } finally {
      root.visible = visible
      shadow.autoUpdate = autoUpdate
      shadow.needsUpdate = needsUpdate
      renderer.setRenderTarget(previous)
    }
  }
}

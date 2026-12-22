// Regenerate the three menu cards from the current game meshes and lighting:
// node scripts/postcards.mjs
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { writeFile } from 'node:fs/promises'

const shots = {
  costa: { eye: [-39, 20, 492], target: [13, 8, 396], fov: 40, grid: 4140 },
  alpine: { eye: [-370, 55, 46], target: [-332, 44, -152], fov: 52, grid: 1370 },
  dunes: { eye: [-65, 31, -678], target: [52, 34, -548], fov: 60, grid: 575 },
}

const { outputFiles } = await build({
  stdin: {
    contents: `
      export {Scene, WebGLRenderer, PerspectiveCamera, PCFSoftShadowMap, ACESFilmicToneMapping} from 'three'
      export { sample, activeTrack } from './src/app/track'
      export { createCar } from './src/rendering/car'
      export { buildWorld } from './src/rendering/world'
      export { lightRig } from './src/rendering/render'
    `,
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  platform: 'browser',
  format: 'iife',
  globalName: 'engine',
})

function render({ id, eye, target, fov, grid }) {
  const engine = window.engine
  if (engine.activeTrack.id !== id) throw new Error('Wrong circuit')
  const scene = new engine.Scene()
  const renderer = new engine.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  const card = document.createElement('canvas')
  card.width = 800
  card.height = 450
  renderer.setSize(card.width * 3, card.height * 3)
  renderer.toneMapping = engine.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.1
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = engine.PCFSoftShadowMap

  const camera = new engine.PerspectiveCamera(fov, card.width / card.height, 0.35, 2000)
  camera.position.set(...eye)
  camera.lookAt(...target)
  const sun = engine.lightRig(scene)
  const anchor = engine.sample(grid)
  sun.target.position.set(anchor.x, anchor.y, anchor.z)
  sun.position.setLength(250).add(sun.target.position)
  Object.assign(sun.shadow.camera, { left: -145, right: 145, bottom: -145, top: 145, near: 2, far: 500 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.mapSize.setScalar(4096)
  engine.buildWorld(scene)
  const colors = [0xef2016, 0x1688fe, 0xff9508]
  colors.forEach((color, i) => {
    const { root } = engine.createCar(color, 7 + i, false)
    const p = engine.sample(grid + i * 21, i % 2 ? 2 : -2)
    root.position.set(p.x, p.y + 0.004, p.z)
    root.rotation.set(p.pitch, -p.heading, 0, 'YXZ')
    scene.add(root)
  })
  renderer.render(scene, camera)
  const ctx = card.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  ctx.filter = 'saturate(1.14) contrast(1.06)'
  ctx.drawImage(renderer.domElement, 0, 0, card.width, card.height)
  return card.toDataURL('image/webp', 0.94).split(',')[1]
}

const browser = await chromium.launch({ channel: 'chromium' })
try {
  for (const [id, shot] of Object.entries(shots)) {
    const page = await browser.newPage()
    // Intercept the document so the real track picker reads its normal query
    // string, without starting a local server or requesting network resources.
    await page.route('**/*', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>VELOCE</title>' })
    )
    await page.goto('http://postcards.invalid/?track=' + id)
    await page.addScriptTag({ content: outputFiles[0].text })
    const image = await page.evaluate(render, { id, ...shot })
    await writeFile('assets/' + id + '.webp', Buffer.from(image, 'base64'))
    await page.close()
  }
} finally {
  await browser.close()
}

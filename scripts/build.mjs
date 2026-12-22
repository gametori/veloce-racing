import { build } from 'esbuild'
import { createHash } from 'node:crypto'
import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'

const out = 'dist'
const vision = 'node_modules/@mediapipe/tasks-vision'
const model = await readFile('assets/hand_landmarker.task')
const modelDigest = 'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1'
if (createHash('sha256').update(model).digest('hex') !== modelDigest) {
  throw new Error('Unexpected MediaPipe model. Check the pinned version in THIRD_PARTY.md.')
}
await mkdir(out + '/vision/wasm', { recursive: true })
for (const id of ['costa', 'alpine', 'dunes']) {
  await copyFile('assets/' + id + '.webp', out + '/' + id + '.webp')
}
const fonts = [
  ['barlow-condensed', '800-italic'],
  ['rajdhani', '600-normal'],
  ['rajdhani', '700-normal'],
]
await Promise.all(
  fonts.map(([name, weight]) => {
    const file = name + '-latin-' + weight + '.woff2'
    return copyFile('node_modules/@fontsource/' + name + '/files/' + file, out + '/' + file)
  })
)
for (const f of ['index.html', 'style.css', 'icon.svg']) await copyFile('src/' + f, out + '/' + f)
for (const f of await readdir(vision + '/wasm')) {
  if (/^vision_\w+\.(wasm|js)$/.test(f)) await copyFile(vision + '/wasm/' + f, out + '/vision/wasm/' + f)
}
await writeFile(out + '/vision/hand_landmarker.task', model)
await build({
  entryPoints: {
    main: 'src/main.ts',
    'vision-worker': 'src/input/vision-worker.ts',
  },
  bundle: true,
  minify: true,
  legalComments: 'eof',
  format: 'iife',
  platform: 'browser',
  target: ['chrome120', 'safari17'],
  outdir: out,
})
// Keep the authority and its dependencies outside the public web root.
await build({
  entryPoints: ['server/entry.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url)" },
  outfile: 'runtime/rooms.mjs',
})
await copyFile('node_modules/ws/LICENSE', 'runtime/ws-LICENSE.txt')
const notices = [await readFile('THIRD_PARTY.md', 'utf8')]
for (const name of ['three', '@fontsource/barlow-condensed', '@fontsource/rajdhani', '@mediapipe/tasks-vision']) {
  const dir = 'node_modules/' + name
  const filename = (await readdir(dir)).find((f) => /^licen[sc]e/i.test(f))
  if (filename) notices.push(name + '\n' + (await readFile(dir + '/' + filename, 'utf8')))
}
await writeFile(out + '/licenses.txt', notices.join('\n\n'))

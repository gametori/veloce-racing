import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

// Only the browser tests need MediaPipe's sample photograph.
const source = 'https://storage.googleapis.com/mediapipe-assets/tasks/testdata/vision/right_hands.jpg?generation=1782185275057115'
const expected = '4b5134daa4cb60465535239535f9f74c2842aba3aa5fd30bf04ef5678f93d87f'
const file = new URL('../tests/fixtures/right_hands.jpg', import.meta.url)
const cached = await readFile(file).catch((error) => {
  if (error.code !== 'ENOENT') throw error
})

function matches(data) {
  return createHash('sha256').update(data).digest('hex') === expected
}

if (!cached || !matches(cached)) {
  const response = await fetch(source, { signal: AbortSignal.timeout(30000) })
  if (!response.ok) throw new Error(`MediaPipe fixture download failed (HTTP ${response.status})`)
  const image = Buffer.from(await response.arrayBuffer())
  if (!matches(image)) throw new Error('Unexpected SHA-256 for MediaPipe test fixture')
  await mkdir(new URL('.', file), { recursive: true })
  await writeFile(file, image)
}

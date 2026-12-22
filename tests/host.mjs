import assert from 'node:assert/strict'

export async function checkHost(url) {
  const get = async (resource, options) => fetch(url + resource, options)
  const home = await get('/')
  assert.equal(home.status, 200)
  assert.match(home.headers.get('content-security-policy'), /connect-src 'self'/)
  assert.match(home.headers.get('permissions-policy'), /microphone=\(\), camera=\(self\)/)
  const markup = await home.text()
  const ids = Array.from(markup.matchAll(/\sid="([^"]+)"/g), (m) => m[1])
  assert.equal(new Set(ids).size, ids.length, 'HTML ids must be unique including sprite symbols')
  assert.equal((await get('/package.json')).status, 404)
  assert.equal((await get('/src/main.ts')).status, 404)
  assert.equal((await get('/unavailable.js')).status, 404)
  assert.equal((await get('/', { method: 'POST' })).status, 404)
  const worker = await get('/vision-worker.js', { method: 'HEAD' })
  assert.equal(worker.status, 200)
  assert.match(worker.headers.get('content-type'), /javascript/)
  const model = await get('/vision/hand_landmarker.task', { method: 'HEAD' })
  assert.equal(model.status, 200)
  const wasm = await get('/vision/wasm/vision_wasm_internal.wasm', { method: 'HEAD' })
  assert.equal(wasm.headers.get('content-type'), 'application/wasm')
}

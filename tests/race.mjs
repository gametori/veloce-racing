import { checkHost } from './host.mjs'
import { on, once } from 'node:events'
import { chromium } from 'playwright'
import { WebSocket } from 'ws'
import { mkdir, readFile } from 'node:fs/promises'
import { strict as assert } from 'node:assert'
import { server } from '../scripts/serve.mjs'

await mkdir('test-results', { recursive: true })
const app = server()
await new Promise((resolve) => app.listen(0, '127.0.0.1', resolve))
const url = 'http://127.0.0.1:' + app.address().port
const browser = await chromium.launch({ channel: 'chromium' })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const errors = []
page.on('pageerror', (e) => {
  console.error(e)
  errors.push(String(e))
})
page.on('console', (msg) => {
  if (msg.type() === 'error' && !msg.text().includes('INFO: Created TensorFlow Lite XNNPACK')) {
    console.log(msg.text())
    errors.push(msg.text())
  }
})
page.on('request', (r) => {
  if (!r.url().startsWith(url + '/') && !r.url().startsWith('data:')) errors.push(r.url())
})
page.setDefaultTimeout(12500)
const shot = (name) => page.screenshot({ path: 'test-results/' + name + '.png' })
const click = (selector) => page.locator(selector).click()
const press = (key) => page.keyboard.press(key)
const wait = (selector) => page.locator(selector).waitFor()
const speed = () => page.locator('#speed-num').textContent().then(Number)
const fixture = await readFile('tests/fixtures/right_hands.jpg', 'base64')

async function fakeWebcam(data) {
  window.requests = 0
  window.capture = 'deny'
  window.devices = [
    { kind: 'videoinput', deviceId: 'first', label: 'Desk cam' },
    { kind: 'videoinput', deviceId: 'second', label: 'MacBook camera' },
  ]
  navigator.mediaDevices.enumerateDevices = async () => window.devices
  navigator.mediaDevices.getUserMedia = async (options) => {
    window.cameraId = options.video.deviceId?.exact
    window.requests++
    if (window.capture === 'deny') throw new DOMException('denied', 'NotAllowedError')
    if (window.cameraId && !window.devices.some((device) => device.deviceId === window.cameraId)) {
      throw new DOMException('disconnected', 'OverconstrainedError')
    }
    const image = new Image()
    image.src = 'data:image/jpeg;base64,' + data
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const ctx = canvas.getContext('2d')
    const stream = (window.stream = canvas.captureStream(30))
    const cameraId = window.cameraId || window.devices[0].deviceId
    stream.getVideoTracks()[0].getSettings = () => ({ deviceId: cameraId })
    const id = setInterval(() => {
      ctx.fillStyle = 'white'
      ctx.fillRect(0, 0, image.width, image.height)
      if (window.capture !== 'lost') {
        ctx.save()
        if (window.capture === 'flip') {
          ctx.translate(image.width, 0)
          ctx.scale(-1, 1)
        }
        if (window.capture.startsWith('palm')) {
          ctx.translate(360, 191)
          ctx.rotate(
            window.capture === 'palmRight' ? -Math.PI / 8 : window.capture === 'palmLeft' ? Math.PI / 8 : 0.155
          )
          ctx.drawImage(image, 360, 0, 360, 382, -180, -191, 360, 382)
        } else if (window.capture.startsWith('low')) {
          ctx.drawImage(image, window.capture === 'lowRight' ? 302 : 18, 174, 396, 210)
        } else ctx.drawImage(image, 0, 0)
        ctx.restore()
      }
      if (!stream.active) clearInterval(id)
    }, 33)
    return stream
  }
}

async function benchmark(mode) {
  if (!process.argv.includes('--benchmark')) return
  const stats = await page.evaluate(async () => {
    const gl = document.querySelector('#view').getContext('webgl2')
    const renderer = gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
    const times = []
    await new Promise((resolve) => {
      const begin = performance.now()
      let previous = begin
      function frame(now) {
        if (now > begin + 3000) times.push(now - previous)
        previous = now
        if (now < begin + 23000) requestAnimationFrame(frame)
        else resolve()
      }
      requestAnimationFrame(frame)
    })
    times.sort((a, b) => a - b)
    return {
      renderer,
      frames: times.length,
      fps: times.length / 20,
      medianMs: times[Math.floor(times.length / 2)],
      p95Ms: times[Math.floor(0.95 * times.length)],
    }
  })
  console.log(mode, JSON.stringify(stats))
  assert.ok(stats.fps >= 30)
  assert.equal(await page.isVisible('#pause'), false)
}

async function onlineHands() {
  const host = new WebSocket(url.replace('http:', 'ws:') + '/ws', { origin: url })
  const send = (packet) => host.send(JSON.stringify(packet))
  const signal = AbortSignal.timeout(30000)
  const replies = on(host, 'message', { signal })
  async function next(matches) {
    while (true) {
      const { value } = await replies.next()
      const reply = JSON.parse(value[0].toString())
      if (reply.type === 'error') throw new Error(reply.message)
      if (matches(reply)) return reply
    }
  }

  try {
    await once(host, 'open', { signal })
    send({ type: 'create', name: 'Apex', track: 'alpine', difficulty: 'medium' })
    const { room } = await next((reply) => reply.type === 'welcome')
    send({ type: 'ready', ready: true })
    await page.goto(url + '/?track=alpine#room=' + room.code)
    await wait('#room-code')
    assert.equal(await page.inputValue('#room-code'), room.code)
    await page.fill('#nickname', '손 조향')
    await page.selectOption('#room-controls', 'hands-auto')
    await click('#join-room')
    await wait('#room-members')
    assert.equal(await page.evaluate(() => window.requests), 0)
    await page.evaluate(() => {
      window.capture = 'hands'
    })
    await click('#ready-room')
    await wait('#calibrate:enabled')
    await click('#calibrate')
    await wait('#room-members')
    const ready = await next(
      (reply) =>
        reply.type === 'room' && reply.room.members.length === 2 && reply.room.members.every((p) => p.ready)
    )
    const guest = ready.room.members.find((p) => p.name === '손 조향')
    assert.ok(guest)
    assert.equal(await page.evaluate(() => window.stream.active), true)
    const guestCar = (matches) => next((reply) => reply.type === 'frame' && matches(reply.cars[guest.slot]))
    send({ type: 'start' })
    await wait('#net-ping')
    assert.equal(await page.textContent('#mode'), 'AUTO')
    await page.waitForFunction(() => Number(document.querySelector('#speed-num').textContent) > 15)
    await page.evaluate(() => {
      window.capture = 'flip'
    })
    await guestCar(({ driver }) => driver.speed > 4 && driver.steer > 0.1)
    await shot('multi-hands')
    await press('Escape')
    await wait('#pause')
    assert.equal(await page.evaluate(() => window.stream.active), false)
    await guestCar(({ driver }) => driver.braking && driver.speed === 0)
    await click('#pause .back')
    await wait('#menu')
    await guestCar((car) => car.dnf)
    assert.equal(await page.evaluate(() => window.stream.active), false)
    console.log(
      'PASS invite, hand calibration, online steering and auto throttle, pause brake, camera release, leave'
    )
  } finally {
    await replies.return()
    host.close()
  }
}

try {
  await checkHost(url)
  await page.addInitScript(fakeWebcam, fixture)
  await page.goto(url)
  await wait('#menu')
  await page.waitForTimeout(450)
  await shot('menu')
  assert.equal(await page.evaluate(() => window.requests), 0)
  await page.setViewportSize({ width: 1280, height: 800 })
  await click('#key-btn')
  assert.equal(await page.getAttribute('#manual-btn', 'aria-pressed'), 'true')
  assert.ok(await page.isDisabled('#auto-btn'))
  await click('#track-picker')
  await shot('tracks')
  assert.equal(await page.locator('#track-options button').count(), 3)
  const distances = new Set()
  for (const [id, country] of [
    ['alpine', 'AUSTRIA'],
    ['dunes', 'UAE'],
    ['costa', 'ITALY'],
  ]) {
    await click('#track-' + id)
    await page.waitForURL('**/?track=' + id)
    await wait('#menu')
    await page.waitForTimeout(300)
    await shot('menu-' + id)
    assert.equal(await page.textContent('#country'), country)
    distances.add(await page.textContent('#length'))
    assert.equal(await page.getAttribute('#key-btn', 'aria-pressed'), 'true')
    if (id !== 'costa') await click('#track-picker')
  }
  assert.equal(distances.size, 3)
  assert.equal(await page.evaluate(() => window.requests), 0)
  console.log('PASS three circuits and preserved control selection')
  await click('#hand-btn')
  await click('#auto-btn')
  await click('#sound-btn')
  assert.equal(await page.getAttribute('#sound-btn', 'aria-label'), '소리 켜기')
  await press('m')
  await click('#settings')
  await page.selectOption('#quality', 'low')
  await page.selectOption('#quality', 'auto')
  await click('#options .back')
  await click('#start')
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('권한'))
  await click('#fallback')
  await wait('#hud')
  assert.equal(await page.textContent('#mode'), 'MANUAL')
  await page.waitForTimeout(3350)
  assert.equal(await speed(), 0)
  await page.keyboard.down('ArrowUp')
  await page.waitForFunction(() => Number(document.querySelector('#speed-num').textContent) > 20)
  await shot('grid')
  await press('c')
  await page.waitForTimeout(300)
  await shot('onboard')
  await press('c')
  await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('자갈'), null, {
    timeout: 18000,
  })
  assert.ok(await page.isHidden('#penalty'), 'Running wide is not a shortcut')
  await page.waitForTimeout(110)
  await shot('gravel')
  await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('복귀'), null, {
    timeout: 18000,
  })
  await shot('wall')
  await page.waitForTimeout(550)
  assert.equal(await speed(), 0, 'Full throttle alone should end against the first barrier')
  await page.keyboard.up('ArrowUp')
  await press('r')
  await wait('#penalty')
  assert.equal(await page.textContent('#penalty'), '+3 SEC')
  await page.waitForFunction(() => document.querySelector('#toast').hidden)
  await page.keyboard.down('w')
  await page.waitForFunction(() => Number(document.querySelector('#speed-num').textContent) > 5)
  await page.keyboard.up('w')
  await press('Escape')
  await wait('#pause')
  const frozen = await speed()
  await page.waitForTimeout(190)
  assert.equal(await speed(), frozen)
  await click('#resume')
  await click('#pause-btn')
  await click('#pause .restart')
  assert.equal(await speed(), 0)
  await press('Escape')
  await click('#pause .back')
  await click('#key-btn')
  await click('#manual-btn')
  await click('#start')
  await page.waitForTimeout(3500)
  assert.equal(await speed(), 0)
  await page.keyboard.down('ArrowUp')
  await page.waitForFunction(() => Number(document.querySelector('#speed-num').textContent) > 25)
  await page.keyboard.up('ArrowUp')
  await page.keyboard.down('s')
  await page.waitForFunction(() => Number(document.querySelector('#speed-num').textContent) === 0)
  await page.keyboard.up('s')
  await press('Escape')
  await click('#pause .back')
  console.log('PASS manual keyboard, no autosteer, collision, recovery, camera denial, restart, pause')
  await click('#hand-btn')
  await click('#manual-btn')
  await page.evaluate(() => {
    window.capture = 'hands'
  })
  await click('#start')
  await wait('#pair-mode')
  assert.equal(await page.getAttribute('#single-mode', 'aria-pressed'), 'true')
  await click('#pair-mode')
  await wait('#calibrate:enabled')
  await click('#calibrate')
  await page.waitForTimeout(3400)
  assert.equal(await speed(), 0)
  await page.keyboard.down('w')
  await page.waitForFunction(() => Number(document.querySelector('#speed-num').textContent) > 10)
  await page.keyboard.up('w')
  await page.evaluate(() => {
    window.capture = 'flip'
  })
  await page.waitForFunction(
    () => parseFloat(document.querySelector('#steering svg').style.transform.slice(7)) > 12
  )
  await page.evaluate(() => {
    window.capture = 'lost'
  })
  await wait('#pause')
  await click('#switch-key')
  assert.equal(await page.evaluate(() => window.stream.active), false)
  await press('Escape')
  await click('#pause .back')
  await click('#hand-btn')
  await page.evaluate(() => {
    window.capture = 'palm'
  })
  await click('#start')
  await click('#single-mode')
  await wait('#calibrate:enabled')
  await wait('#hud')
  await page.keyboard.down('ArrowUp')
  await page.waitForFunction(() => Number(document.querySelector('#speed-num').textContent) > 20)
  await page.evaluate(() => {
    window.capture = 'palmRight'
  })
  await page.waitForFunction(
    () => parseFloat(document.querySelector('#steering svg').style.transform.slice(7)) > 12
  )
  await page.evaluate(() => {
    window.capture = 'palmLeft'
  })
  await page.waitForFunction(
    () => parseFloat(document.querySelector('#steering svg').style.transform.slice(7)) < -12
  )
  await page.keyboard.up('ArrowUp')
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    Reflect.deleteProperty(document, 'hidden')
  })
  await wait('#pause')
  assert.equal(await page.evaluate(() => window.stream.active), false)
  await click('#pause .restart')
  await wait('#camera')
  assert.equal(await page.getAttribute('#single-mode', 'aria-pressed'), 'true')
  await click('#camera .back')
  await click('#hand-btn')
  await click('#auto-btn')
  await page.evaluate(() => {
    window.capture = 'lowLeft'
  })
  await click('#start')
  await click('#single-mode')
  await page.evaluate(() => {
    window.capture = 'palm'
  })
  await wait('#calibrate:enabled')
  await click('#calibrate')
  await press('Escape')
  await click('#pause .restart')
  assert.equal(
    await page.getAttribute('#single-mode', 'aria-pressed'),
    'true',
    'Restart preserves the selected steering method'
  )
  await click('#pair-mode')
  await page.evaluate(() => {
    window.capture = 'lowLeft'
  })
  await wait('#calibrate:enabled')
  await click('#calibrate')
  await press('Escape')
  await click('#pause .back')
  console.log('PASS single palm, auto calibration, steering both ways with throttle and hidden tab release')
  await click('#hand-btn')
  await click('#auto-btn')
  await page.evaluate(() => {
    window.capture = 'lowLeft'
  })
  await click('#start')
  await wait('#camera-device:visible')
  await page.selectOption('#camera-device', 'second')
  await page.waitForFunction(() => window.cameraId === 'second')
  await wait('#calibrate:enabled')
  await wait('#hand-points:visible')
  assert.equal(await page.inputValue('#camera-device'), 'second')
  await shot('off-center')
  await wait('#hud')
  assert.equal(await page.textContent('#mode'), 'AUTO')
  await page.evaluate(() => {
    window.capture = 'lowRight'
  })
  await page.waitForTimeout(650)
  const tilt = await page.locator('#steering svg').evaluate((el) => parseFloat(el.style.transform.slice(7)))
  assert.ok(Math.abs(tilt) < 6, 'parallel movement should not steer')
  await press('Space')
  await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('기준'))
  await page.waitForFunction(() => Number(document.querySelector('#speed-num').textContent) > 10)
  await benchmark('hands')
  await press('Escape')
  await wait('#pause')
  assert.equal(await page.evaluate(() => window.stream.active), false)
  const stopped = await speed()
  await page.evaluate(() => {
    window.devices = window.devices.slice(0, 1)
  })
  await click('#resume')
  await wait('#camera-device:enabled')
  await page.selectOption('#camera-device', 'first')
  await wait('#calibrate:enabled')
  await page.waitForFunction(() => document.getElementById('camera-device').hidden)
  await click('#calibrate')
  assert.ok(Math.abs((await speed()) - stopped) < 10)
  await press('Escape')
  await page.evaluate(() => {
    window.devices = [{ kind: 'videoinput', deviceId: 'third', label: 'Replacement' }]
  })
  await click('#resume')
  await wait('#calibrate:enabled')
  assert.equal(
    await page.evaluate(() => window.cameraId),
    undefined,
    'A single available camera must not be pinned to an old id'
  )
  await click('#camera .back')
  await wait('#pause')
  await click('#resume')
  await click('#fallback')
  assert.equal(await page.textContent('#mode'), 'MANUAL')
  assert.ok(Math.abs((await speed()) - stopped) < 18)
  await press('Escape')
  await click('#pause .back')
  assert.equal(await page.evaluate(() => window.stream.active), false)
  assert.deepEqual(errors, [])
  console.log('PASS camera+manual, camera+auto, loss, release, no outside requests')
  await onlineHands()
  assert.deepEqual(errors, [])
} catch (e) {
  console.log((await page.locator('body').innerText()).slice(0, 500))
  await shot('failure')
  throw e
} finally {
  await browser.close()
  app.close()
}

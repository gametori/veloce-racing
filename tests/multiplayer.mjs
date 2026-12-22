import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'

// Keep Chromium's actual WebSocket handshake, origin and transport. Delay driving
// traffic at the guest only, and never retain the welcome token in the trace.
function observeRace(delay) {
  const probe = (window.probe = { connections: 0, frames: [], cameraRequests: 0 })
  navigator.mediaDevices.getUserMedia = async () => {
    probe.cameraRequests++
    throw new DOMException('Camera blocked by test', 'NotAllowedError')
  }
  navigator.clipboard.writeText = async (value) => {
    probe.invite = value
  }
  const NativeSocket = window.WebSocket
  window.WebSocket = class extends NativeSocket {
    constructor(...args) {
      super(...args)
      probe.disconnect = () => this.close(4090, 'test disconnect')
      probe.replay = (frame) => this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(frame) }))
      this.addEventListener('message', (event) => {
        const msg = JSON.parse(event.data)
        if (msg.type === 'welcome') {
          probe.slot = msg.slot
          probe.connections++
        }
        if (msg.type !== 'frame' && msg.type !== 'pong') return
        if (delay && event.isTrusted) {
          event.stopImmediatePropagation()
          setTimeout(() => {
            if (this.readyState === NativeSocket.OPEN) {
              this.dispatchEvent(new MessageEvent('message', { data: event.data, origin: event.origin }))
            }
          }, delay)
          return
        }
        if (msg.type !== 'frame') return
        probe.frames.push(msg)
        if (probe.frames.length > 80) probe.frames.shift()
        if (msg.ack[probe.slot] >= probe.gasSeq && probe.ackMs === undefined) {
          probe.ackMs = performance.now() - probe.down
        }
      })
    }
    send(data) {
      const msg = JSON.parse(data)
      if (msg.type !== 'input' && msg.type !== 'ping') return super.send(data)
      if (msg.input?.gas) probe.gasSeq ??= msg.seq
      if (!delay) return super.send(data)
      setTimeout(() => {
        if (this.readyState === NativeSocket.OPEN) super.send(data)
      }, delay)
    }
  }

  window.addEventListener('keydown', ({ code }) => {
    if (code === 'KeyZ') probe.braking = performance.now()
    if (code !== 'KeyX' || probe.down !== undefined) return
    probe.down = performance.now()
    function sample() {
      if (Number(document.getElementById('speed-num').textContent) > 0) {
        probe.hudMs = performance.now() - probe.down
      } else requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
  })
}

const capture = (page, name) => page.screenshot({ path: `test-results/multi-${name}.png` })
const errors = []
async function prepare(page, origin, track, name, delay) {
  page.setDefaultTimeout(18000)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(observeRace, delay)
  await page.goto(`${origin}/?track=${track}${delay ? '#room=OLD123' : ''}`)
  if (delay) {
    assert.equal(await page.inputValue('#room-code'), 'OLD123')
    await page.selectOption('#room-controls', 'keyboard')
  } else {
    await page.click('#key-btn')
    await capture(page, 'menu')
    await page.click('#online')
  }
  await page.fill('#nickname', name)
}

async function lobby(host, guest, origin) {
  await Promise.all([prepare(host, origin, 'alpine', 'Apex', 0), prepare(guest, origin, 'costa', '코스타', 50)])
  await capture(host, 'entry')
  await host.click('#create-room')
  await host.waitForSelector('#room-id')
  const code = (await host.textContent('#room-id')).trim()
  assert.match(code, /^[A-Z0-9]{6}$/)
  await host.click('#copy-room')
  const invite = new URL(await host.evaluate(() => window.probe.invite))
  assert.equal(invite.origin, origin)
  assert.equal(invite.search, '?track=alpine')
  assert.equal(invite.hash, '#room=' + code)
  await guest.fill('#room-code', code)
  await guest.click('#join-room')
  await guest.waitForURL((url) => url.searchParams.get('track') === 'alpine')
  await guest.waitForSelector('#room-id')
  assert.equal(new URL(guest.url()).hash, '')
  assert.equal((await guest.textContent('#room-id')).trim(), code)
  assert.equal(await guest.inputValue('#room-controls'), 'keyboard')
  await host.click('#ready-room')
  await guest.selectOption('#room-controls', 'hands-auto')
  await guest.click('#ready-room')
  await guest.waitForFunction(() => document.querySelector('#status').textContent.includes('권한'))
  assert.equal(await guest.evaluate(() => window.probe.cameraRequests), 1)
  assert.equal(await host.evaluate(() => window.probe.cameraRequests), 0)
  assert.ok(!(await host.isVisible('#start-room:enabled')), 'Cannot start while another driver is calibrating')
  await guest.click('#fallback')
  await guest.waitForSelector('#room-members')
  assert.equal(await guest.inputValue('#room-controls'), 'keyboard')
  await host.waitForSelector('#start-room:enabled')
  await capture(host, 'lobby')
  await host.click('#start-room')
  await Promise.all(
    [host, guest].map(async (page) => {
      await page.waitForSelector('#net-ping')
      await page.waitForFunction(() => window.probe.frames.at(-1)?.elapsed > 0.15)
      assert.equal(await page.textContent('#speed-num'), '0')
      assert.equal(await page.textContent('#mode'), 'MANUAL')
    })
  )
  assert.ok(parseInt(await guest.textContent('#net-ping'), 10) >= 98)
  console.log('PASS invite, cross-track join, camera denial and fallback, ready, ping and synchronized start')
}

async function drive(host, guest) {
  const pages = [host, guest]
  const slots = await Promise.all(pages.map((page) => page.evaluate(() => window.probe.slot)))
  assert.notEqual(slots[0], slots[1])
  await Promise.all(pages.map((page) => page.keyboard.down('x')))
  const traces = await Promise.all(
    pages.map(async (page, i) => {
      await page.waitForFunction((slots) => {
        const { frames, ackMs, hudMs } = window.probe
        return hudMs > 0 && ackMs > 0 && slots.every((slot) => frames.at(-1).cars[slot].driver.speed > 7)
      }, slots)
      const remoteName = await page.textContent(`#net-order [data-slot="${slots[1 - i]}"] .driver-name`)
      assert.equal(remoteName.trim(), i ? 'Apex' : '코스타')
      return page.evaluate(() => {
        const { frames, hudMs, ackMs } = window.probe
        return { frames, hudMs, ackMs }
      })
    })
  )
  const hostFrames = new Map(traces[0].frames.map((f) => [f.tick, f.cars]))
  const shared = traces[1].frames.filter(
    (f) => hostFrames.has(f.tick) && slots.every((s) => f.cars[s].driver.speed > 0)
  )
  assert.ok(shared.length >= 2, 'At least two simultaneous snapshots must have both drivers moving')
  const first = shared[0]
  const last = shared.at(-1)
  assert.equal(last.cars.length, 6)
  for (const slot of slots) {
    assert.ok(last.cars[slot].driver.s > first.cars[slot].driver.s, 'Both human cars must advance')
  }
  assert.deepEqual(hostFrames.get(last.tick), last.cars, 'Both drivers must see the same authoritative grid')
  for (const [i, { hudMs, ackMs }] of traces.entries()) {
    console.log(
      `PASS ${i ? '+100 ms RTT' : 'loopback'}: first HUD speed ${hudMs.toFixed(1)} ms, server ack ${ackMs.toFixed(1)} ms`
    )
  }
  assert.ok(traces[1].ackMs >= 98 && traces[1].hudMs < traces[1].ackMs, 'Prediction must precede delayed ack')
  await capture(guest, 'race')
  const stopMs = await Promise.all(
    pages.map(async (page) => {
      await page.keyboard.up('x')
      await page.keyboard.down('z')
      const stopped = await page.waitForFunction(() => {
        const { frames, slot, braking } = window.probe
        if (
          frames.at(-1).cars[slot].driver.speed === 0 &&
          document.querySelector('#speed-num').textContent === '0'
        )
          return Math.round(performance.now() - braking)
      })
      await page.keyboard.up('z')
      return stopped.jsonValue()
    })
  )
  console.log('Brake to HUD and server both stopped, including vehicle deceleration (ms):', stopMs)
  await guest.keyboard.press('r')
  await host.waitForFunction((slot) => window.probe.frames.at(-1).cars[slot].penalty === 3, slots[1])
  await guest.waitForSelector('#penalty')
  assert.equal(await guest.textContent('#penalty'), '+3 SEC')
  console.log('PASS matching authoritative positions, brake convergence and shared recovery penalty')
}

async function resumeAndLeave(host, guest) {
  const before = await guest.evaluate(() => {
    const { slot, frames, connections } = window.probe
    window.probe.disconnect()
    return { slot, connections, tick: frames.at(-1).tick, round: frames.at(-1).round }
  })
  await guest.waitForFunction((before) => {
    const { frames, connections } = window.probe
    return connections > before.connections && frames.at(-1).tick > before.tick
  }, before)
  await guest.waitForSelector('#hud')
  assert.equal(await guest.evaluate(() => window.probe.slot), before.slot)
  assert.equal(await guest.evaluate(() => window.probe.frames.at(-1).round), before.round)
  assert.equal(await guest.textContent('#penalty'), '+3 SEC')
  await guest.keyboard.down('x')
  await host.waitForFunction((slot) => window.probe.frames.at(-1).cars[slot].driver.speed > 3, before.slot)
  await guest.keyboard.up('x')
  await guest.keyboard.press('Escape')
  await guest.click('#pause .back')
  await guest.waitForSelector('#menu')
  console.log('PASS same car, race and penalty on reconnect, restored input, leave to menu')

  // Deliver two synthetic lap boundaries before the next draw, including the
  // final snapshot that immediately replaces the HUD with the standings.
  await host.evaluate(() => {
    const { frames, slot, replay } = window.probe
    const frame = structuredClone(frames.at(-1))
    for (const lap of [94, 91.5]) {
      const car = frame.cars[slot]
      car.laps.push(lap)
      car.bestLap = lap
      frame.elapsed = car.laps.reduce((a, b) => a + b, 0)
      frame.tick = 360 + frame.elapsed * 120
      if (car.laps.length === 2) car.finish = frame.elapsed
      replay(frame)
    }
  })
  await host.click('#leave-room')
  await host.waitForSelector('#menu')
  assert.equal(await host.textContent('#best'), '01:31.500')
  await host.reload()
  await host.waitForSelector('#menu')
  assert.equal(await host.textContent('#best'), '01:31.500')
  console.log('PASS faster final clean lap persists through immediate finish and reload')
}

await mkdir('test-results', { recursive: true })
const target = process.argv[2] ? new URL(process.argv[2]) : null
if (target) assert.ok(['localhost', '127.0.0.1'].includes(target.hostname), 'Use a local test server')
const app = target ? null : (await import('../scripts/serve.mjs')).server()
const browser = await chromium.launch({ channel: 'chromium' })
const host = await browser.newPage({ viewport: { width: 1280, height: 800 } })
const guest = await browser.newPage({ viewport: { width: 1280, height: 720 } })
try {
  if (app) await new Promise((resolve) => app.listen(0, '127.0.0.1', resolve))
  const origin = target?.origin ?? 'http://127.0.0.1:' + app.address().port
  await lobby(host, guest, origin)
  await drive(host, guest)
  await resumeAndLeave(host, guest)
  assert.deepEqual(errors, [])
} catch (e) {
  console.error(errors)
  await Promise.allSettled([capture(host, 'host-failure'), capture(guest, 'guest-failure')])
  throw e
} finally {
  await browser.close()
  app?.close()
}

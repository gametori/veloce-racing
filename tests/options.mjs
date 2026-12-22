import { strict as assert } from 'node:assert'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'
import { server } from '../scripts/serve.mjs'

await mkdir('test-results', { recursive: true })
const browser = await chromium.launch({ channel: 'chromium' })
const app = server()
await new Promise((resolve) => app.listen(0, '127.0.0.1', resolve))
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
page.setDefaultTimeout(12000)
const errors = []
page.on('pageerror', (error) => errors.push(String(error)))
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text())
})

const click = (selector) => page.locator(selector).click()
const press = (key) => page.keyboard.press(key)
const shot = (name) => page.screenshot({ path: `test-results/options-${name}.png` })
const labels = () => page.locator('#bindings kbd').allTextContents()
const gas = '[data-control="gas"]'
const split = ['X', 'Z', '←', '→']

async function difficulty(level) {
  assert.equal(await page.inputValue('#difficulty'), level)
  assert.equal(await page.locator('[data-level][aria-pressed=true]').getAttribute('data-level'), level)
}

async function configure() {
  await page.waitForSelector('#menu')
  await difficulty('medium')
  for (const level of ['easy', 'hard', 'medium']) {
    await click(`[data-level="${level}"]`)
    await difficulty(level)
  }
  await click('#settings')
  assert.ok(await page.isChecked('#racing-line'))
  assert.equal(await page.inputValue('#layout'), 'split')
  assert.deepEqual(await labels(), split)
  await shot('default')
  await page.selectOption('#difficulty', 'hard')
  await difficulty('hard')
  await page.selectOption('#quality', 'low')
  await page.selectOption('#layout', 'formula')
  assert.deepEqual(await labels(), ['A', 'Z', ',', '.'])
  await page.selectOption('#layout', 'classic')
  assert.deepEqual(await labels(), ['W', 'S', 'A', 'D'])
  await page.selectOption('#layout', 'split')
  await click(gas)
  await press('z')
  assert.match(await page.textContent('#binding-hint'), /사용 중/)
  assert.equal(await page.getAttribute(gas, 'aria-pressed'), 'true')
  await shot('conflict')
  await press('Escape')
  assert.ok(await page.isVisible('#options'))
  assert.deepEqual(await labels(), split)
  await click(gas)
  await press('l')
  assert.equal(await page.getAttribute(gas, 'aria-pressed'), 'true')
  assert.ok(await page.isChecked('#racing-line'))
  await press('k')
  assert.equal(await page.inputValue('#layout'), 'custom')
  await page.uncheck('#racing-line')
  await click('#options .back')
  await page.reload()
  await page.waitForSelector('#menu')
  await difficulty('hard')
  await click('#settings')
  assert.equal(await page.isChecked('#racing-line'), false)
  assert.equal(await page.inputValue('#quality'), 'low')
  assert.equal(await page.inputValue('#layout'), 'custom')
  assert.deepEqual(await labels(), ['K', 'Z', '←', '→'])
  await shot('saved')
  await click('#options .back')
  await click('#key-btn')
  assert.match(await page.textContent('#hint'), /K 가속/)
  console.log('PASS difficulty, presets, conflicting and reserved keys, cancel and saved remapping')
}

// Check actual glyph positions. A fixed outer width can still hide shifting digits.
async function timer() {
  const samples = await page.locator('#time').evaluate(async (node) => {
    await document.fonts.ready
    const samples = []
    const end = performance.now() + 3500
    while (samples.length < 16 && performance.now() < end) {
      await new Promise(requestAnimationFrame)
      const text = node.textContent
      if (samples.at(-1)?.text === text) continue
      const rect = node.getBoundingClientRect()
      const geometry = [rect.x, rect.y, rect.width, rect.height]
      for (let i = 0; i < text.length; i++) {
        const range = document.createRange()
        range.setStart(node.firstChild, i)
        range.setEnd(node.firstChild, i + 1)
        const slot = range.getBoundingClientRect()
        geometry.push(slot.x, slot.width)
      }
      samples.push({ text, geometry })
    }
    return samples
  })
  assert.ok(samples.length >= 11, 'The live timer must keep advancing')
  for (const [i, { text, geometry }] of samples.entries()) {
    assert.match(text, /^\d\d:\d\d\.\d$/)
    if (i) assert.ok(text > samples[i - 1].text)
    geometry.forEach((value, j) => {
      assert.ok(Math.abs(value - samples[0].geometry[j]) < 0.25, `Timer shifted at ${text}, measurement ${j}`)
    })
  }
  console.log('PASS fixed timer geometry', samples[0].text, 'to', samples.at(-1).text)
}

async function pauseSettings() {
  await press('Escape')
  await page.waitForSelector('#pause')
  const frozen = await page.textContent('#time')
  await click('#pause-settings')
  assert.ok(await page.isDisabled('#difficulty'))
  await difficulty('hard')
  await page.selectOption('#layout', 'split')
  await page.selectOption('#quality', 'auto')
  assert.deepEqual(await labels(), split)
  await shot('paused')
  await click('#options .back')
  await page.waitForSelector('#pause')
  assert.equal(await page.textContent('#time'), frozen)
  await click('#resume')
  await page.waitForSelector('#hud')
  await page.waitForFunction((time) => document.getElementById('time').textContent > time, frozen)
}

async function views() {
  await press('c')
  assert.equal(await page.getAttribute('body', 'data-pov'), 'onboard')
  assert.equal(await page.textContent('#camera-name'), '1인칭')
  await press('l')
  assert.ok(await page.isChecked('#racing-line'))
  await page.waitForFunction(() => document.getElementById('toast').textContent.includes('켜짐'))
  await shot('onboard')
  await click('#camera-btn')
  assert.equal(await page.getAttribute('body', 'data-pov'), 'chase')
  assert.equal(await page.textContent('#camera-name'), '3인칭')
  await press('l')
  assert.equal(await page.isChecked('#racing-line'), false)
  await press('l')
  assert.ok(await page.isChecked('#racing-line'))
  console.log('PASS pause settings, frozen clock, resume, camera button and C/L shortcuts')
}

async function steer(key, sign) {
  await page.keyboard.down(key)
  await page.waitForFunction((direction) => {
    const wheel = document.querySelector('#steering svg')
    return parseFloat(wheel.style.transform.slice(7)) * direction > 6
  }, sign)
  await page.keyboard.up(key)
}

// Read the HUD against game time, independent of browser frame scheduling.
async function sample(minimum = 0) {
  const reading = await page.waitForFunction((minimum) => {
    const [minutes, seconds] = document.getElementById('time').textContent.split(':').map(Number)
    const time = Math.round((minutes * 60 + seconds) * 10)
    const speed = Number(document.getElementById('speed-num').textContent)
    return time >= minimum && { time, speed }
  }, minimum)
  return reading.jsonValue()
}

async function driving() {
  await click('#start')
  await page.waitForSelector('#hud')
  assert.equal(await page.textContent('#mode'), 'MANUAL')
  assert.equal(await page.textContent('#time'), '00:00.0')
  await page.keyboard.down('x')
  await page.waitForFunction(() => document.getElementById('time').textContent !== '00:00.0')
  await timer()
  await page.keyboard.up('x')
  assert.equal((await sample()).speed, 0, 'Rebinding must release the original gas key')
  await page.keyboard.down('k')
  await page.waitForFunction(() => Number(document.getElementById('speed-num').textContent) >= 20)
  await page.keyboard.up('k')
  await page.keyboard.down('z')
  await page.waitForFunction(() => document.getElementById('speed-num').textContent === '0')
  await page.keyboard.up('z')
  await pauseSettings()
  await views()

  await page.keyboard.down('x')
  await steer('ArrowLeft', -1)
  await page.waitForFunction(() => Number(document.getElementById('speed-num').textContent) >= 100)
  await page.keyboard.up('x')
  const launch = await sample()
  const coast = await sample(launch.time + 6)
  await page.keyboard.down('z')
  await steer('ArrowRight', 1)
  const brake = await sample(coast.time + 6)
  await page.keyboard.up('z')
  assert.ok(coast.speed < launch.speed && coast.speed > launch.speed * 0.9, 'Coasting should preserve momentum')
  assert.ok(coast.speed - brake.speed > 3 * (launch.speed - coast.speed), 'Braking must slow the car faster')
  assert.ok(brake.speed > 0, 'The test car must stay clear of the wall')
  await shot('split')
  await click('#pause-btn')
  await click('#pause .back')
  await click('#settings')
  assert.ok(await page.isEnabled('#difficulty'), 'Menu difficulty must unlock after leaving the race')
  console.log('PASS X + left, coast, Z + right (km/h)', launch.speed, coast.speed, brake.speed)
}

try {
  await page.goto('http://127.0.0.1:' + app.address().port)
  await configure()
  await driving()
  assert.deepEqual(errors, [])
} catch (error) {
  console.error(errors)
  await shot('failure')
  throw error
} finally {
  await browser.close()
  app.close()
}

import { strict as assert } from 'node:assert'
import { mkdir } from 'node:fs/promises'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { server } from '../scripts/serve.mjs'

await mkdir('test-results', { recursive: true })
const driver = await build({ entryPoints: ['tests/drive-browser.mjs'], bundle: true, write: false })
const browser = await chromium.launch({ channel: 'chromium' })
const app = server()
await new Promise((resolve) => app.listen(0, '127.0.0.1', resolve))
const url = 'http://127.0.0.1:' + app.address().port
const shortcut = process.argv.includes('--cut')
const realtime = process.argv.includes('--benchmark')
const noLine = process.argv.includes('--no-line')
const tracks = ['costa', 'alpine', 'dunes']

function milliseconds(text) {
  const [minutes, seconds, fraction] = text.split(/[:.]/).map(Number)
  return minutes * 60000 + seconds * 1000 + fraction
}

async function cutChicane(page, shot) {
  await page.evaluate(() => window.driver.cross())
  assert.ok(await page.isHidden('#penalty'), 'No penalty until the car rejoins')
  assert.match(await page.textContent('#toast'), /코스 이탈/)
  await shot('runoff')
  await page.evaluate(() => window.driver.rejoin())
  assert.ok(await page.isVisible('#penalty'))
  assert.equal(await page.textContent('#penalty'), '+3 SEC')
  assert.ok(await page.isVisible('#toast'))
  assert.match(await page.textContent('#toast'), /^코너 단축\s+\+3초$/)
  await shot('rejoin')
}

async function endurance(page, track, showLine) {
  const prefix = track + (shortcut ? '-cut' : '') + (showLine ? '' : '-no-line')
  const shot = (name) => page.screenshot({ path: `test-results/${prefix}-${name}.png` })
  await page.goto(`${url}/?track=${track}`)
  await page.waitForSelector('#menu')
  assert.equal(await page.evaluate(() => window.driver.track), track)
  assert.equal(await page.textContent('#best'), '--:--.---', 'Records must be isolated by circuit')
  assert.equal(await page.inputValue('#difficulty'), 'medium')
  if (!showLine && track === tracks[0]) {
    await page.click('#settings')
    assert.ok(await page.isChecked('#racing-line'), 'Guide must be enabled by default')
    await page.uncheck('#racing-line')
    await page.click('#options .back')
  }
  assert.equal(await page.isChecked('#racing-line'), showLine)
  await page.click('#key-btn')
  await shot('menu')
  await page.click('#start')
  await page.waitForFunction(() => window.driver.ready, undefined, { polling: 50 })
  assert.equal(await page.textContent('#mode'), 'MANUAL')
  if (
    (shortcut || (realtime && track === 'alpine')) &&
    (await page.getAttribute('body', 'data-pov')) !== 'onboard'
  )
    await page.keyboard.press('c')
  if (realtime && track !== 'alpine' && (await page.getAttribute('body', 'data-pov')) === 'onboard')
    await page.keyboard.press('c')
  if (realtime) {
    const stats = await page.evaluate(() => window.driver.benchmark())
    console.log(track, await page.getAttribute('body', 'data-pov'), JSON.stringify(stats))
    assert.ok(stats.metres > 750 && stats.fps >= 30)
    await shot('benchmark')
    return
  }

  if (noLine) await page.evaluate(() => window.driver.record())
  await page.evaluate(() => window.driver.approach())
  await shot('approach')
  for (const [lap, fraction] of [
    [1, 0],
    [2, 1.5],
  ]) {
    await page.evaluate((distance) => window.driver.bend(distance), fraction)
    assert.equal(await page.textContent('#lap'), String(lap))
    assert.ok(await page.isVisible('#hud'))
    await shot('lap-' + lap)
    if (lap === 1) {
      if (shortcut) await cutChicane(page, shot)
      await page.evaluate(() => window.driver.beforeBrake())
      assert.ok(await page.isVisible('#hud'))
      await shot('before-brake')
      await page.evaluate(() => window.driver.corner())
      assert.ok(await page.isVisible('#hud'))
      await shot('corner')
    }
    if (shortcut && lap === 2) assert.equal(await page.textContent('#hud-best'), '--:--.---')
  }
  const result = await page.evaluate(() => window.driver.finish())
  assert.ok(result.frames > 1000)
  assert.deepEqual(result.keys, ['ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowUp'])
  await page.waitForSelector('#result')
  assert.equal(await page.textContent('#finish-place'), result.position + '위로 완주')
  const rows = page.locator('#results div b')
  const [first, second, total] = result.times
  const times = (await page.locator('#sector-times b').allTextContents()).map(Number)
  assert.equal(times.length, 8)
  for (const [i, lap] of [first, second].entries()) {
    const sum = times.slice(i * 4 + 1, i * 4 + 4).reduce((a, b) => a + b)
    assert.ok(Math.abs(Math.round(sum * 1000) - milliseconds(lap)) <= 2, 'Sector sum agrees with lap time')
  }
  const expected = shortcut ? [first, second, '00:03.000', total] : result.times
  assert.deepEqual(await rows.allTextContents(), expected)
  assert.equal(milliseconds(total), Math.round(result.elapsed * 1000) + (shortcut ? 3000 : 0))
  assert.ok(Math.abs(milliseconds(first) + milliseconds(second) - milliseconds(total)) <= 1)
  if (shortcut) assert.match(await page.textContent('#results'), /포함된 페널티/)
  await page.keyboard.down('ArrowUp')
  await shot('finish')
  await page.keyboard.up('ArrowUp')
  assert.deepEqual(await rows.allTextContents(), expected, 'The clock must stop at the finish')
  await page.click('#result .back')
  const best = shortcut ? second : [first, second].sort()[0]
  assert.match(best, /^\d\d:\d\d\.\d\d\d$/)
  assert.equal(await page.textContent('#best'), best)
  if (!shortcut) {
    await page.click('#track-picker')
    const record = page.locator('#track-' + track + ' .split')
    await record.waitFor()
    assert.equal(await record.textContent(), best, 'Circuit picker must refresh before reload')
    await shot('record')
  }
  await page.reload()
  await page.waitForSelector('#menu')
  assert.equal(await page.textContent('#best'), best)
  assert.equal(await page.isChecked('#racing-line'), showLine, 'Guide preference must survive reload')
  console.log('PASS', prefix, result.frames, 'accelerated frames, lap 1 / lap 2 / total', ...result.times)
  return result.trace
}

async function runSuite(showLine) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(String(error)))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  const traces = new Map()
  try {
    await page.addInitScript({ content: driver.outputFiles[0].text })
    for (const track of tracks) {
      traces.set(track, await endurance(page, track, showLine))
      assert.deepEqual(errors, [])
    }
    return traces
  } catch (error) {
    console.error(errors)
    await page.screenshot({ path: 'test-results/endurance-failure.png' })
    throw error
  } finally {
    await page.close()
  }
}

try {
  if (noLine && !realtime) {
    const visible = await runSuite(true)
    const hidden = await runSuite(false)
    for (const track of tracks) {
      const baseline = visible.get(track)
      const replay = hidden.get(track)
      assert.equal(replay.length, baseline.length)
      baseline.forEach((frame, i) => assert.equal(replay[i], frame, track + ' guide mismatch on frame ' + i))
      console.log('PASS', track, baseline.length, 'matching input and HUD frames with guide on and off')
    }
  } else await runSuite(!noLine)
} finally {
  await browser.close()
  app.close()
}

import { chromium } from 'playwright'
import { strict as assert } from 'node:assert'
import { checkHost } from './host.mjs'

const url = 'http://127.0.0.1:5178'
await checkHost(url)
const browser = await chromium.launch({ channel: 'chromium' })
const page = await browser.newPage()
const errors = []
page.on('pageerror', (err) => errors.push(err))
await page.addInitScript(() => {
  navigator.mediaDevices.getUserMedia = async () => {
    throw new DOMException('denied', 'NotAllowedError')
  }
})
try {
  await page.goto(url)
  await page.waitForSelector('#menu')
  for (const [width, height] of [
    [1280, 720],
    [1512, 875],
    [1728, 1117],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height })
    for (const panel of ['#menu', '#tracks', '#options', '#camera', '#multi', '#multi:has(#room-id:visible)']) {
      if (panel === '#multi') await page.click('#online')
      if (panel.includes('#room-id')) await page.click('#create-room')
      if (panel === '#tracks') await page.click('#track-picker')
      if (panel === '#options') await page.click('#settings')
      if (panel === '#camera') {
        await page.click('#manual-btn')
        await page.click('#start')
      }
      await page.waitForSelector(panel)
      const clipped = await page.locator(panel + ' button:visible').evaluateAll((buttons) =>
        buttons
          .filter((button) => {
            const b = button.getBoundingClientRect()
            return b.left < 0 || b.top < 0 || b.right > innerWidth || b.bottom > innerHeight
          })
          .map((b) => b.id || b.textContent)
      )
      assert.deepEqual(clipped, [], panel + ' ' + width + '×' + height + ' controls')
      if (panel.includes('#room-id')) await page.click('#leave-room')
      else if (panel !== '#menu' && panel !== '#multi') await page.click(panel + ' .back')
    }
    console.log('PASS viewport', width, height)
  }
  await page.click('#full')
  await page.waitForFunction(() => !!document.fullscreenElement)
  await page.keyboard.press('f')
  await page.waitForFunction(() => !document.fullscreenElement)
  assert.deepEqual(errors, [])
  console.log('PASS full screen, production launcher, host and controls')
} finally {
  await browser.close()
}

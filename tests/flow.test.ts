import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RaceClock, formatTime, Settings } from '../src/app/session'
import { adjustScale } from '../src/rendering/scale'

test('Given the grid, countdown ignores long stalls and accepts only fixed physics steps after green', () => {
  const clock = new RaceClock()
  let steps = 0
  const run = (n: number, dt = 1 / 60) => {
    for (let i = 0; i < n; i++)
      clock.advance(dt, true, () => {
        steps++
      })
  }
  run(1, 5)
  assert.ok(clock.countdown > 2.8)
  run(170)
  assert.equal(steps, 0)
  run(20)
  assert.ok(steps > 5 && steps < 40)
  const previous = steps
  run(60)
  assert.equal(steps - previous, 120)
})

test('Given the user loses hand tracking, pause within one second and stop all physics', () => {
  const clock = new RaceClock()
  for (let i = 0; i < 200; i++) clock.advance(1 / 60, true, () => {})
  const advance = (tracked: boolean) => clock.advance(0.1, tracked, () => {})
  advance(false)
  advance(true)
  assert.equal(clock.lost, false)
  for (let i = 0; i < 9; i++) advance(false)
  assert.equal(clock.lost, true)
  clock.advance(0.1, false, () => assert.fail('paused'))
})

test('Given a slow GPU, step down gradually with a lower bound, then recover', () => {
  assert.ok(adjustScale(1, 34) < 1)
  assert.equal(adjustScale(1, 17), 1)
  assert.ok(adjustScale(0.8, 14) > 0.8)
  assert.ok(adjustScale(0.6, 50) >= 0.6)
})

test('Given a new personal best, keep the quicker valid lap and survive unavailable storage', () => {
  const mem = new Map<string, string>()
  const store = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v)
    },
  }
  const a = new Settings(store)
  assert.equal(a.best, null)
  a.record(75)
  a.record(83)
  assert.equal(new Settings(store).best, 75)
  a.record(0)
  assert.equal(a.best, 75)
  const b = new Settings({
    getItem() {
      throw Error()
    },
    setItem() {
      throw Error()
    },
  })
  b.record(81)
  assert.equal(b.best, 81)
  assert.equal(formatTime(65.297), '01:05.297')
  assert.equal(formatTime(null), '--:--.---')
})

test('each circuit has an independent best and existing Costa laps stay available', () => {
  const mem = new Map([['veloce:costa:lap:v1', '82.5']])
  const store = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v)
    },
  }
  assert.equal(new Settings(store, 'costa').best, 82.5)
  assert.equal(new Settings(store, 'alpine').best, null)
  new Settings(store, 'alpine').record(97)
  new Settings(store, 'dunes').record(63)
  assert.equal(new Settings(store, 'costa').best, 82.5)
  assert.equal(new Settings(store, 'alpine').best, 97)
  assert.equal(new Settings(store, 'dunes').best, 63)
})

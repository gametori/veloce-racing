import test from 'node:test'
import assert from 'node:assert/strict'
import { controls, keyName, presets, rebind, type Bindings } from '../src/input/controls'
import { preferences } from '../src/app/preferences'
import { liveTime } from '../src/app/session'

test('two hands use adjacent pedals and steer independently, with legacy controls available', () => {
  const held = (...codes: string[]) => controls(new Set(codes), presets.split)
  const drive = { steer: -1, gas: true, brake: false }
  assert.deepEqual(held('KeyX', 'ArrowLeft'), drive)
  assert.deepEqual(held('ArrowUp', 'ArrowLeft'), drive)
  assert.deepEqual(held('KeyW', 'KeyA'), drive)
  assert.deepEqual(held('KeyZ', 'ArrowRight'), { steer: 1, gas: false, brake: true })
  assert.equal(held('KeyA', 'ArrowRight').steer, 0)
  assert.deepEqual(controls(new Set(['KeyA', 'Comma']), presets.formula), drive)
  assert.equal(keyName('Period'), '.')
})
test('custom keys stay unique, cannot shadow game shortcuts, and take priority over aliases', () => {
  const binding: Bindings = { ...presets.split }
  assert.equal(rebind(binding, 'gas', 'KeyR'), false)
  assert.equal(rebind(binding, 'brake', 'Space'), false)
  assert.equal(rebind(binding, 'gas', 'KeyZ'), false)
  assert.equal(rebind(binding, 'gas', 'KeyA'), true)
  assert.deepEqual(controls(new Set(['KeyA']), binding), { steer: 0, gas: true, brake: false })
  assert.equal(controls(new Set(['KeyX']), binding).gas, false)
})
test('preferences tolerate damaged data and preserve explicitly disabled guidance', () => {
  const defaults = preferences(null)
  assert.equal(defaults.difficulty, 'medium')
  assert.equal(defaults.line, true)
  assert.deepEqual(preferences('['), defaults)
  assert.deepEqual(preferences('{"keys":{"gas":"KeyR"},"difficulty":"other"}'), defaults)
  const setup = { ...defaults, line: false, keys: presets.formula, difficulty: 'hard', pov: 'onboard' }
  assert.deepEqual(preferences(JSON.stringify(setup)), setup)
})
test('only live timing is shown in tenths with stable minute rollover', () => {
  assert.equal(liveTime(59.9998), '00:59.9')
  assert.equal(liveTime(60), '01:00.0')
  assert.equal(liveTime(60.094), '01:00.0')
  assert.equal(liveTime(79.91), '01:19.9')
})

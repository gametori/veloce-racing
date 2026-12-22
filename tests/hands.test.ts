import { strict as assert } from 'node:assert'
import { test, type TestContext } from 'node:test'
import { HandSteering } from '../src/input/hands'
import { PalmSearch, projectPoint } from '../src/input/vision/search'
import { measureWheel, wheelAngle, WheelSignal } from '../src/input/vision/wheel'

test('distant hand search covers all four corners, keeps a matching crop, and periodically retries the whole image', () => {
  const search = new PalmSearch()
  const corners = new Set<string>()
  for (let frame = 0; frame < 10; frame++) {
    const region = search.region(1280, 720)
    if (frame % 5 === 0) assert.equal(region, null)
    else {
      assert.ok(region)
      const { x, y, size } = region
      assert.ok(x >= 0 && y >= 0 && x + size <= 1280 && y + size <= 720)
      if (x === 0 || x + size === 1280) corners.add(x + ',' + y)
    }
    search.record(0, 2)
  }
  assert.equal(corners.size, 4)
  assert.equal(search.region(1280, 720), null)
  search.record(0, 2)
  const match = search.region(1280, 720)
  search.record(2, 2)
  search.record(0, 2)
  assert.deepEqual(search.region(1280, 720), match)
  search.record(0, 2)
  assert.notDeepEqual(search.region(1280, 720), match)
})

test('search retries a partial pair once while leaving ambiguous single-palm detections in view', () => {
  const search = new PalmSearch()
  search.record(1, 2)
  assert.equal(search.region(1280, 720), null)
  search.record(1, 2)
  const next = search.region(1280, 720)
  assert.ok(next)
  search.record(2, 1)
  search.record(2, 1)
  assert.deepEqual(search.region(1280, 720), next)
})

test('detected crop coordinates project to the same point on the full mirrored camera preview', () => {
  const region = { x: 0, y: 208, size: 512 }
  assert.deepEqual(projectPoint({ x: 0.75, y: 0.5 }, region, 1280, 720), { x: 0.9, y: 464 / 720 })
})

// Coordinates are the unmirrored camera feed. The lower palm on the left of
// this image belongs to the driver's right arm, as in a clockwise turn.
function hand(x: number, y: number) {
  return Array.from({ length: 21 }, () => ({ x, y }))
}

function placedPalm(x: number, y: number, size: number) {
  const palm = hand(x, y - size / 4)
  palm[0].y = y + size
  palm[5].x -= size / 2
  palm[17].x += size / 2
  return palm
}

test('lower, smaller palms at the edge retain their relative turn and normalized mirrored preview positions', () => {
  const close = measureWheel([placedPalm(0.5, 0.7, 0.1), placedPalm(0.75, 0.55, 0.1)], 1280, 720)
  const far = measureWheel([placedPalm(0.2, 0.86, 0.032), placedPalm(0.12, 0.908, 0.032)], 1280, 720)
  assert.ok(close && far && close.angle > 15)
  assert.ok(Math.abs(close.angle - far.angle) < 1e-8)
  assert.deepEqual(
    far.points.map(({ x, y }) => [Math.round(x * 1000), Math.round(y * 1000)]),
    [
      [800, 860],
      [880, 908],
    ]
  )
})

test('small distinct palms remain usable at the same spacing that would merge large palms', () => {
  const pair = (size: number) => [placedPalm(0.6, 0.5, size), placedPalm(0.68, 0.5, size)]
  assert.equal(wheelAngle(pair(0.04), 640, 480), 0)
  assert.equal(wheelAngle(pair(0.15), 640, 480), null)
  assert.equal(wheelAngle([placedPalm(0.6, 0.5, 0.04), placedPalm(0.61, 0.8, 0.04)], 640, 480), null)
  assert.equal(wheelAngle([hand(-0.1, 0.3), hand(0.4, 0.8)], 640, 480), null)
})

test('clockwise steering is positive regardless of hand order and respects the video aspect ratio', () => {
  const hands = [hand(0.25, 0.75), hand(0.75, 0.25)]
  const angle = (Math.atan2(360, 640) * 180) / Math.PI
  assert.equal(wheelAngle(hands, 1280, 720), angle)
  assert.equal(wheelAngle(hands.reverse(), 1280, 720), angle)
  const left = wheelAngle([hand(0.7, 0.7), hand(0.3, 0.3)], 640, 640)
  assert.ok(left !== null && Math.abs(left + 45) < 1e-10)
})

test('finger motion alone cannot turn the wheel', () => {
  const right = hand(0.25, 0.5)
  right[8].y = 0.1
  assert.equal(wheelAngle([right, hand(0.75, 0.5)], 640, 480), 0)
})

test('missing, malformed and overlapping hands are not usable', () => {
  const palm = hand(0.4, 0.45)
  for (const other of [[], hand(0.44, 0.6), hand(0.8, NaN)]) {
    assert.equal(wheelAngle([palm, other], 640, 480), null)
  }
  assert.equal(wheelAngle([palm], 640, 480), null)
  assert.equal(wheelAngle([], 640, 480), null)
})

function raisedHand(knuckleX: number, knuckleY: number) {
  const palm = hand(knuckleX, knuckleY)
  palm[0] = { x: 0.5, y: 0.75 }
  return palm
}

test('one-palm mode measures wrist roll from vertical with mirrored, aspect-correct direction', () => {
  const upright = raisedHand(0.5, 0.25)
  upright[12].x = 0.1
  assert.equal(wheelAngle([upright], 640, 480, true), 0)
  for (const direction of [-1, 1]) {
    const turned = raisedHand(0.5 - 0.15 * direction, 0.55)
    const angle = wheelAngle([turned], 640, 480, true)
    assert.ok(angle !== null && Math.abs(angle - direction * 45) < 1e-10)
  }
})

test('one-palm mode accepts distant lower palms and sideways grips', () => {
  const small = measureWheel([placedPalm(0.1, 0.9, 0.028)], 640, 480, true)
  assert.ok(small && small.points.length === 1)
  assert.ok(Math.abs(small.points[0].x - 0.9) < 1e-8)
  const sideways = wheelAngle([raisedHand(0.31, 0.79)], 640, 480, true)
  assert.ok(sideways && sideways > 90)
})

test('one-palm mode rejects a second hand, inverted or foreshortened wrist, and missing landmarks', () => {
  const upright = raisedHand(0.5, 0.25)
  for (const hands of [
    [upright, raisedHand(0.3, 0.4)],
    [raisedHand(0.6, 0.98)],
    [raisedHand(0.5, 0.74)],
    [raisedHand(NaN, 0.3)],
    [[]],
    [],
  ]) {
    assert.equal(wheelAngle(hands, 640, 480, true), null)
  }
})

function pose(degrees: number, single: boolean) {
  const radians = (degrees * Math.PI) / 180
  const dx = 0.2 * Math.cos(radians)
  const dy = 0.2 * Math.sin(radians)
  return single
    ? [raisedHand(0.5 - dy, 0.75 - dx)]
    : [placedPalm(0.5 + dx, 0.5 - dy, 0.06), placedPalm(0.5 - dx, 0.5 + dy, 0.06)]
}

test('tilted two-hand and sideways single-palm neutrals retain both full locks through vertical', () => {
  for (const single of [false, true]) {
    for (const sign of [-1, 1]) {
      const neutral = sign * (single ? 110 : 65)
      const signal = new WheelSignal()
      let time = 0
      function sample(turn: number) {
        const angle = wheelAngle(pose(neutral + turn, single), 640, 640, single, signal.neutral)
        assert.ok(angle !== null, 'lost a valid turn of ' + turn + '° from ' + neutral + '°')
        assert.ok(Math.abs(angle - neutral - turn) < 1e-8)
        time += 40
        signal.update(angle, time)
        return signal.read(time).steer
      }
      sample(0)
      assert.equal(signal.calibrate(time), true)
      for (const direction of [1, -1]) {
        for (let step = 1; step <= 40; step++) assert.ok(sample(step * direction) * direction >= 0)
        assert.equal(sample(40 * direction), direction)
        for (let step = 39; step >= 0; step--) sample(step * direction)
        assert.equal(sample(0), 0)
      }
    }
  }
})

test('calibration removes a natural wrist offset and suppresses small tremors and single-frame spikes', () => {
  const signal = new WheelSignal()
  assert.equal(signal.calibrate(0), false)
  signal.update(-13, 1)
  assert.equal(signal.calibrate(2), true)
  assert.equal(signal.read(2).angle, 0)
  for (const [i, angle] of [-12, -14, -12, 38, -13].entries()) {
    const t = (i + 1) * 40
    signal.update(angle, t)
    assert.equal(signal.read(t).steer, 0)
  }
})

test('intentional motion ramps up and reaches bounded full lock in both directions', () => {
  const signal = new WheelSignal()
  signal.update(0, 0)
  signal.update(20, 40)
  const mid = signal.read(40).angle
  assert.ok(mid > 0 && mid < 20)
  for (let t = 80; t <= 400; t += 40) signal.update(50, t)
  assert.equal(signal.read(400).steer, 1)
  for (let t = 440; t <= 800; t += 40) signal.update(-50, t)
  assert.equal(signal.read(800).steer, -1)
})

test('brief occlusion is tolerated, then stale steering centers even if camera frames stop', () => {
  const signal = new WheelSignal()
  signal.update(-20, 100)
  signal.update(null, 140)
  assert.equal(signal.read(150).tracked, true)
  assert.ok(signal.read(150).steer < 0)
  assert.deepEqual(signal.read(460), { steer: 0, angle: 0, tracked: false, stableFor: 0, points: [] })
  assert.equal(signal.calibrate(460), false)
  signal.update(15, 500)
  assert.ok(signal.read(510).steer > 0)
  signal.update(-25, 400)
  assert.ok(signal.read(520).steer > 0)
})

test('comfortable tilted neutral is timed by real samples and can be calibrated again while driving', () => {
  const signal = new WheelSignal()
  const points = [{ x: 0.84, y: 0.8 }]
  for (let t = 0; t <= 1500; t += 50) signal.update(24 + Math.sin(t), t, points)
  assert.equal(signal.read(1650).stableFor, 1500)
  assert.deepEqual(signal.read(1650).points, points)
  assert.equal(signal.calibrate(1650), true)
  assert.equal(signal.read(1650).steer, 0)
  signal.update(10, 1700, points)
  assert.equal(signal.read(1700).stableFor, 0)
  assert.ok(signal.read(1700).steer < 0)
  assert.equal(signal.calibrate(1700), true)
  assert.equal(signal.read(1700).steer, 0)
})

test('drift, outliers, missing detections and camera stalls interrupt a neutral hold', () => {
  const signal = new WheelSignal()
  for (let t = 0; t <= 400; t += 100) signal.update(-35 + t / 100, t)
  assert.equal(signal.read(400).stableFor, 400)
  signal.update(-30, 500)
  assert.equal(signal.read(500).stableFor, 0)
  signal.update(-31, 600)
  signal.update(27, 700)
  assert.equal(signal.read(700).stableFor, 0)
  signal.update(-30, 800)
  signal.update(-30, 900)
  assert.equal(signal.read(900).stableFor, 100)
  signal.update(null, 1000)
  assert.equal(signal.read(1000).stableFor, 0)
  assert.equal(signal.calibrate(1000), false)
  signal.update(-30, 1100)
  assert.equal(signal.read(1100).stableFor, 0)
  signal.update(-30, 1200)
  assert.equal(signal.read(1600).stableFor, 0)
  signal.update(-30, 1800)
  assert.equal(signal.read(1800).stableFor, 0)
})

function cameraPreview() {
  return { srcObject: null } as unknown as HTMLVideoElement
}

function mockCamera(t: TestContext, getUserMedia: (options: MediaStreamConstraints) => Promise<MediaStream>) {
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } })
  t.after(() => {
    Reflect.deleteProperty(navigator, 'mediaDevices')
  })
}

test('a selected camera is requested exactly, default setup leaves device choice open', async (t) => {
  const requests: MediaStreamConstraints[] = []
  mockCamera(t, async (options) => {
    requests.push(options)
    throw new DOMException('denied', 'NotAllowedError')
  })
  const wheel = new HandSteering(cameraPreview())
  await wheel.start(false)
  await wheel.start(true, 'built-in')
  const [standard, chosen] = requests.map((r) => r.video as MediaTrackConstraints)
  assert.equal(standard.deviceId, undefined)
  assert.deepEqual(chosen.deviceId, { exact: 'built-in' })
  assert.ok(requests.every((r) => r.audio === false))
})

test(
  'canceling while permission is pending releases the caller and stops a late stream',
  { timeout: 1000 },
  async (t) => {
    let resolve!: (stream: MediaStream) => void
    const promise = new Promise<MediaStream>((accept) => {
      resolve = accept
    })
    let requests = 0
    const stop = t.mock.fn()
    mockCamera(t, () => {
      requests++
      return promise
    })
    const preview = cameraPreview()
    const wheel = new HandSteering(preview)
    assert.equal(requests, 0)
    const pending = wheel.start()
    assert.equal(requests, 1)
    wheel.stop()
    await pending
    resolve({ getTracks: () => [{ stop }] } as unknown as MediaStream)
    await Promise.resolve()
    assert.equal(stop.mock.callCount(), 1)
    assert.equal(preview.srcObject, null)
    assert.equal(wheel.read().tracked, false)
    assert.equal(wheel.read().error, '')
  }
)

test('denied camera access reports a Korean recovery hint with no motion', async (t) => {
  mockCamera(t, async () => {
    throw new DOMException('denied', 'NotAllowedError')
  })
  const wheel = new HandSteering(cameraPreview())
  await wheel.start()
  assert.match(wheel.read().error, /권한/)
  assert.equal(wheel.read().steer, 0)
  wheel.stop()
  assert.equal(wheel.read().error, '')
})

test('camera disconnect during preview startup releases tracks, clears video and reports the loss', async (t) => {
  const track = Object.assign(new EventTarget(), { stop: t.mock.fn() })
  mockCamera(t, async () => ({ getTracks: () => [track] }) as unknown as MediaStream)
  const preview = cameraPreview()
  preview.play = async () => {
    track.dispatchEvent(new Event('ended'))
  }
  const wheel = new HandSteering(preview)
  await wheel.start()
  assert.equal(track.stop.mock.callCount(), 1)
  assert.equal(preview.srcObject, null)
  assert.match(wheel.read().error, /연결/)
  assert.equal(wheel.calibrate(), false)
})

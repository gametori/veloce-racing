import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision'
import { PalmSearch, projectPoint } from './vision/search'
import { measureWheel, type CameraFrame, type VisionMessage } from './vision/wheel'

const send = (message: VisionMessage) => self.postMessage(message)

async function load() {
  const files = await FilesetResolver.forVisionTasks('/vision/wasm')
  const detector = await HandLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: '/vision/hand_landmarker.task', delegate: 'CPU' },
    runningMode: 'VIDEO',
    numHands: 2,
  })
  const search = new PalmSearch()
  const crop = new OffscreenCanvas(512, 512)
  const context = crop.getContext('2d')
  self.onmessage = ({ data: { image, time, singlePalm, neutral } }: MessageEvent<CameraFrame>) => {
    try {
      const region = context && search.region(image.width, image.height)
      if (region) {
        context.drawImage(image, region.x, region.y, region.size, region.size, 0, 0, crop.width, crop.height)
      }
      const input = region ? crop : image
      const { landmarks } = detector.detectForVideo(input, time)
      const measurement = measureWheel(landmarks, input.width, input.height, singlePalm, neutral)
      // Keep an ambiguous pair in view in single-palm mode instead of zooming onto one hand.
      search.record(landmarks.length, singlePalm ? 1 : 2)
      if (measurement && region) {
        measurement.points = measurement.points.map((point) =>
          projectPoint(point, region, image.width, image.height)
        )
      }
      send({ type: 'sample', measurement, time })
    } catch {
      send({ type: 'failed' })
    } finally {
      image.close()
    }
  }
  send({ type: 'ready' })
}

void load().catch(() => send({ type: 'failed' }))

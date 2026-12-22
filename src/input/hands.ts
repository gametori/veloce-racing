import { WheelSignal, type CameraFrame, type VisionMessage } from './vision/wheel'

const DETECTION_ERROR = '손 인식을 시작할 수 없습니다. 다시 시도하거나 키보드로 전환하세요.'

function stopTracks(stream: MediaStream) {
  for (const track of stream.getTracks()) track.stop()
}

export class HandSteering {
  private wheel = new WheelSignal()
  private session?: AbortController
  private stream?: MediaStream
  private worker?: Worker
  private frame?: number
  private error = ''

  constructor(private readonly video: HTMLVideoElement) {}

  start(singlePalm = false, deviceId?: string): Promise<void> {
    this.stop()
    this.session = new AbortController()
    const { signal } = this.session
    // The browser's permission prompt cannot be programmatically dismissed.
    // Release the UI on cancel and discard any late grant in open().
    const canceled = new Promise<void>((resolve) => {
      signal.addEventListener('abort', () => resolve(), { once: true })
    })
    const streaming = this.open(signal, singlePalm, deviceId).catch((error) => {
      if (signal.aborted) return
      this.fail(
        error?.name === 'NotAllowedError'
          ? '카메라 권한을 허용하거나 키보드로 전환하세요.'
          : '카메라를 사용할 수 없습니다. 다른 앱에서 사용 중인지 확인하세요.'
      )
    })
    return Promise.race([streaming, canceled])
  }

  private async open(signal: AbortSignal, singlePalm: boolean, deviceId?: string) {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: 'user' }),
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { max: 30 },
      },
      audio: false,
    })
    if (signal.aborted) return stopTracks(stream)
    this.stream = stream
    for (const track of stream.getTracks()) {
      track.addEventListener('ended', () => this.fail('카메라 연결이 끊겼습니다.'), { signal })
    }
    this.video.srcObject = stream
    this.video.muted = true
    this.video.playsInline = true
    await this.video.play()
    if (signal.aborted) return
    this.track(signal, singlePalm)
  }

  private track(signal: AbortSignal, singlePalm: boolean) {
    const worker = (this.worker = new Worker('/vision-worker.js'))
    const failed = () => {
      if (!signal.aborted) this.fail(DETECTION_ERROR)
    }
    worker.onerror = failed
    worker.onmessage = ({ data }: MessageEvent<VisionMessage>) => {
      if (signal.aborted) return
      if (data.type === 'failed') return failed()
      if (data.type === 'sample') {
        this.wheel.update(data.measurement?.angle ?? null, data.time, data.measurement?.points)
      }

      // Request the next decoded frame only after the worker replies. This
      // bounds memory and avoids building a lagging queue on slower hardware.
      this.frame = this.video.requestVideoFrameCallback(async (time) => {
        if (signal.aborted) return
        this.frame = undefined
        try {
          const image = await createImageBitmap(this.video)
          if (signal.aborted) return image.close()
          const frame: CameraFrame = { image, time, singlePalm, neutral: this.wheel.neutral }
          worker.postMessage(frame, [image])
        } catch {
          failed()
        }
      })
    }
  }

  private fail(message: string) {
    this.stop()
    this.error = message
  }

  stop() {
    this.session?.abort()
    this.session = undefined
    if (this.frame !== undefined) this.video.cancelVideoFrameCallback(this.frame)
    this.frame = undefined
    this.worker?.terminate()
    this.worker = undefined
    if (this.stream) stopTracks(this.stream)
    this.stream = undefined
    this.video.srcObject = null
    this.wheel = new WheelSignal()
    this.error = ''
  }

  calibrate() {
    return this.wheel.calibrate(performance.now())
  }

  read() {
    return { ...this.wheel.read(performance.now()), error: this.error }
  }
}

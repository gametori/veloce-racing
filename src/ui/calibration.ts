import type { HandSteering } from '../input/hands'

const preview = document.querySelector<HTMLVideoElement>('#preview')!
const picker = document.querySelector<HTMLSelectElement>('#camera-device')!
const guide = document.querySelector<SVGSVGElement>('#hand-points')!
const status = document.getElementById('status')!
const progress = document.getElementById('progress')!
const confirm = document.querySelector<HTMLButtonElement>('#calibrate')!
const line = guide.querySelector('line')!
const palms = Array.from(guide.querySelectorAll('circle'))
const hold = 1500
let request = 0
export async function connect(hand: HandSteering, single: boolean) {
  const current = ++request
  picker.disabled = true
  status.textContent = '카메라를 준비하고 있습니다.'
  const selected = picker.value
  await hand.start(single, selected)
  if (current !== request) return
  const stream = preview.srcObject
  picker.disabled = false
  // If an explicitly selected device disappeared, let the player choose
  // another camera without silently activating a different one.
  if (!stream && !selected) return
  // Labels are available only once the player has granted access.
  try {
    const devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput')
    if (current !== request || stream !== preview.srcObject) return
    const id = selected || (stream instanceof MediaStream && stream.getVideoTracks()[0]?.getSettings().deviceId)
    picker.replaceChildren(
      new Option('기본 카메라', ''),
      ...devices.map((d, i) => new Option(d.label || '카메라 ' + (i + 1), d.deviceId))
    )
    picker.hidden = !!stream && devices.length < 2
    if (!stream && !devices.some((d) => d.deviceId === selected)) {
      const unavailable = new Option('카메라 다시 선택', selected)
      unavailable.disabled = true
      picker.add(unavailable)
    }
    picker.value = picker.hidden ? '' : id || ''
  } catch {
    if (current === request && !selected) picker.hidden = true
  }
}

function markers(points: { x: number; y: number }[]) {
  const w = preview.videoWidth,
    h = preview.videoHeight
  guide.style.display = points.length && w && h ? 'block' : 'none'
  if (!points.length || !w || !h) return
  // SVG's centered "meet" matches the video element's object-fit:contain.
  guide.setAttribute('viewBox', '0 0 ' + w + ' ' + h)
  line.style.display = points.length === 2 ? '' : 'none'
  palms.forEach((dot, i) => {
    const point = points[i]
    dot.style.display = point ? '' : 'none'
    if (!point) return
    const x = String(point.x * w),
      y = String(point.y * h)
    dot.setAttribute('cx', x)
    dot.setAttribute('cy', y)
    dot.setAttribute('r', String(0.032 * h))
    line.setAttribute('x' + (i + 1), x)
    line.setAttribute('y' + (i + 1), y)
  })
}

export function ready(hand: HandSteering, single: boolean, rejoining: boolean, lobby = false) {
  const { points, stableFor, error } = hand.read()
  markers(points)
  const detected = points.length > 0
  confirm.disabled = !detected
  progress.style.transform = 'scaleX(' + Math.min(1, stableFor / hold) + ')'
  const hint = single ? '한 손만 카메라에 보여 주세요.' : '화면 어디든 양손이 보이면 됩니다.'
  const action = lobby ? '준비 완료' : rejoining ? '재개' : '출발'
  const text =
    error ||
    (detected
      ? '이 자세를 유지하면 자동으로 ' + action + '합니다.'
      : picker.disabled
        ? '카메라를 준비하고 있습니다.'
        : hint)
  if (status.textContent !== text) status.textContent = text
  status.classList.toggle('ok', detected)
  return detected && stableFor >= hold
}

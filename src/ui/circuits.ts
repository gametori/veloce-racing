import { activeTrack } from '../app/track'
import { tracks, type Track, type TrackId } from '../simulation/track'
import type { Race } from '../simulation/race'
import { Settings, formatTime } from '../app/session'

const destinations: Record<TrackId, { title: string; country: string; description: string }> = {
  costa: { title: 'COSTA AZZURRA', country: 'ITALY', description: '해안 도로와 연속 헤어핀' },
  alpine: { title: 'ALPEN RING', country: 'AUSTRIA', description: '산악 고저차와 급격한 방향 전환' },
  dunes: { title: 'DUNE SPRINT', country: 'UAE', description: '긴 사막 직선과 고속 코너' },
}

export function mapView(canvas: HTMLCanvasElement, track: Track) {
  const ctx = canvas.getContext('2d')!
  const w = canvas.width,
    h = canvas.height
  let minX = Infinity,
    maxX = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity
  for (let s = 0; s < track.length; s += 5) {
    const { x, z } = track.sample(s)
    minX = Math.min(minX, x)
    maxX = Math.max(maxX, x)
    minZ = Math.min(minZ, z)
    maxZ = Math.max(maxZ, z)
  }
  const scale = Math.min((w - 42) / (maxZ - minZ), (h - 42) / (maxX - minX))
  function point(s: number): [number, number] {
    const { x, z } = track.sample(s)
    return [w * 0.5 - (z - (maxZ + minZ) * 0.5) * scale, h * 0.5 + (x - (maxX + minX) * 0.5) * scale]
  }
  const line = new Path2D()
  for (let s = 0; s < track.length; s += 5) line.lineTo(...point(s))
  line.closePath()
  function blip(s: number, color: string, size: number) {
    ctx.beginPath()
    ctx.arc(...point(s), size, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()
    ctx.lineWidth = 4
    ctx.strokeStyle = '#fff'
    ctx.stroke()
  }
  return (race?: Race) => {
    ctx.clearRect(0, 0, w, h)
    ctx.lineJoin = 'round'
    ctx.lineWidth = race ? 18 : 13
    ctx.strokeStyle = '#0a0e19a6'
    ctx.stroke(line)
    ctx.lineWidth = race ? 8 : 7
    ctx.strokeStyle = '#ffffffed'
    ctx.stroke(line)
    if (race) for (const rival of race.rivals) if (!rival.inactive) blip(rival.s, '#1e2837', 8)
    blip(race?.player.s ?? 0, '#ff3624', race ? 15 : 11)
  }
}

export function prepareCircuits(select: (id: TrackId) => void) {
  const { title, country } = destinations[activeTrack.id]
  document.title = 'VELOCE · ' + title
  document.body.dataset.track = activeTrack.id
  document.querySelector('#view')!.setAttribute('aria-label', title + ' 서킷')
  const [first, last] = title.split(' ')
  document.querySelector('h1')!.replaceChildren(first, document.createElement('br'), last)
  document.getElementById('country')!.textContent = country
  document.querySelector('.track .flag')!.classList.add(activeTrack.id)
  mapView(document.querySelector('#circuit')!, activeTrack)()
  const options = document.getElementById('track-options')!
  const template = document.querySelector<HTMLTemplateElement>('#track-template')!
  for (const track of tracks) {
    const info = destinations[track.id]
    const card = template.content.firstElementChild!.cloneNode(true) as HTMLButtonElement
    card.id = 'track-' + track.id
    card.setAttribute('aria-pressed', String(track.id === activeTrack.id))
    card.querySelector('img')!.src = '/' + track.id + '.webp'
    card.querySelector('.flag')!.classList.add(track.id)
    card.querySelector('.country')!.textContent = info.country
    card.querySelector('.distance')!.textContent = (track.length / 1000).toFixed(3) + ' KM'
    card.querySelector('strong')!.textContent = info.title
    card.querySelector('small')!.textContent = info.description
    card.querySelector('.split')!.textContent = formatTime(new Settings(undefined, track.id).best)
    mapView(card.querySelector('canvas')!, track)()
    card.onclick = () => select(track.id)
    options.append(card)
  }
}

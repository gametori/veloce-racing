import { LAPS, type Race } from '../simulation/race'
import { LENGTH, activeTrack } from '../app/track'
import { mapView } from './circuits'
import { surfaceAt } from '../simulation/limits'
import { drivetrain } from '../simulation/drivetrain'
import { blindSpots, Sectors } from './feedback'
import { type Settings, formatTime, liveTime } from '../app/session'

export const element = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
export function label(id: string, text: string) {
  const node = element(id)
  if (node.textContent !== text) node.textContent = text
}

export class Hud {
  private drawMap = mapView(element<HTMLCanvasElement>('map'), activeTrack)
  private advisoryUntil = 0
  private advisory = ''
  private lastPenalty = 0
  private lastCutPenalty = 0
  private manual = false
  brakeKey = 'Z'
  private sectors = new Sectors(LENGTH)
  private sectorUntil = 0
  private previousLapPenalty = 0
  private wheel = document.querySelector<SVGSVGElement>('#steering svg')!
  private completedTime = 0
  private lapBanner = ''
  private lastLap = 0

  constructor(private settings: Settings) {
    label('length', (LENGTH / 1000).toFixed(3) + ' KM')
    label('laps', LAPS + ' LAPS')
    label('lap-total', '/ ' + LAPS)
    this.records()
  }

  private records() {
    const time = formatTime(this.settings.best)
    label('best', time)
    label('hud-best', time)
    const card = document.querySelector('#track-' + activeTrack.id + ' .split')
    if (card) card.textContent = time
  }

  setPedals(auto: boolean) {
    this.manual = !auto
    label('mode', auto ? 'AUTO' : 'MANUAL')
  }

  record(lap: number) {
    this.settings.record(lap)
    this.records()
  }

  notify(text: string, time: number, duration = 1.8) {
    this.advisory = text
    this.advisoryUntil = time + duration
  }

  reset(auto: boolean) {
    this.setPedals(auto)
    this.sectors = new Sectors(LENGTH)
    this.sectorUntil = 0
    this.advisoryUntil = this.previousLapPenalty = this.lastCutPenalty = this.lastPenalty = 0
    this.advisory = ''
    this.lastLap = this.completedTime = 0
    this.lapBanner = ''
  }

  update(race: Race, countdown: number, angle: number, tracked: boolean, officialSectors?: readonly number[]) {
    const driver = race.player
    const laps = race.lapTimes
    const crossed = this.lastLap !== laps.length
    if (crossed) {
      const split = laps[laps.length - 1]
      this.lapBanner = 'LAP ' + laps.length + '　' + formatTime(split)
      if (!officialSectors && race.penalty === this.previousLapPenalty) this.record(split)
      this.previousLapPenalty = race.penalty
      this.lastLap = laps.length
      this.completedTime += split
    }
    const { gear, rpm } = drivetrain(driver.speed)
    label('pos', String(race.position))
    label('lap', String(Math.min(laps.length + 1, LAPS)))
    label('time', liveTime(Math.max(0, race.time - this.completedTime)))
    const sector = officialSectors
      ? this.sectors.sync(officialSectors)
      : this.sectors.update(driver.s, race.time, crossed ? this.completedTime : undefined)
    if (sector) {
      const diff = sector.delta
      const delta = diff === null ? '' : '   ' + (diff < 0 ? '−' : '+') + Math.abs(diff).toFixed(3)
      label('sector', 'S' + sector.number + '   ' + formatTime(sector.time) + delta)
      element('sector').dataset.delta = diff === null ? '' : diff < 0 ? 'faster' : 'slower'
      this.sectorUntil = race.time + 3.8
    }
    element('sector').hidden = race.time >= this.sectorUntil
    const traffic = blindSpots(race)
    element('left-car').hidden = !traffic.left
    element('right-car').hidden = !traffic.right
    label('speed-num', String(Math.round(driver.speed * 3.6)))
    label('gear-num', countdown > 0 ? 'N' : String(gear))
    element('rpm').style.transform = 'scaleX(' + rpm + ')'
    element('pressure').style.transform = 'scaleX(' + driver.brakePressure + ')'
    element('throttle').style.transform = 'scaleX(' + driver.throttle + ')'
    this.drawMap(race)
    this.wheel.style.transform = 'rotate(' + angle + 'deg)'
    element('signal').hidden = countdown <= -0.72
    label('signal', countdown > 0 ? String(Math.ceil(countdown)) : 'GO')
    if (race.penalty > this.lastPenalty) {
      const cause = race.stewards.penalty > this.lastCutPenalty ? '코너 단축' : '트랙 복귀'
      this.notify(cause + '   +' + (race.penalty - this.lastPenalty) + '초', race.time, 3)
      this.lastCutPenalty = race.stewards.penalty
      this.lastPenalty = race.penalty
    }
    element('penalty').hidden = race.penalty === 0
    label('penalty', '+' + race.penalty + ' SEC')
    const brake = this.manual && race.brakeAdvice && !driver.blocked
    element('brake-cue').hidden = !brake
    element('brake-cue').classList.toggle('applied', driver.braking)
    label('brake-cue', driver.braking ? '제동 중' : '브레이크 ' + this.brakeKey)
    let message = ''
    if (!tracked) message = '손을 카메라에 보여 주세요'
    else if (driver.blocked) message = '방호벽 충돌　·　안쪽으로 조향 또는 R로 복귀 (+3초)'
    else if (race.time < this.advisoryUntil) message = this.advisory
    else if (driver.offTrack) {
      const surface = surfaceAt(driver.s, driver.offset, activeTrack)
      const verge = activeTrack.id === 'dunes' ? '모래' : '잔디'
      message =
        surface === 'asphalt'
          ? '코스 이탈　·　코너 단축 시 +3초'
          : (surface === 'gravel' ? '자갈' : verge) + ' 구간　·　접지력 감소'
    } else if (race.time - this.completedTime < 3.5) message = this.lapBanner
    element('toast').hidden = !message
    label('toast', message)
    const showGuide = race.time <= 4 && angle === 0
    element('guide').hidden = !showGuide
    element('steering').hidden = showGuide
  }

  finish(race: Race) {
    label('finish-place', race.position + '위로 완주')
    const results = element('results')
    results.replaceChildren()
    const add = (name: string, time: number) => {
      const row = document.createElement('div')
      const value = document.createElement('b')
      value.textContent = formatTime(time)
      row.append(name, value)
      results.append(row)
    }
    race.lapTimes.forEach((lap, index) => add('LAP ' + (index + 1), lap))
    if (race.penalty > 0) add('포함된 페널티', race.penalty)
    add('총 기록', race.time)
    const table = element('sector-times')
    table.replaceChildren()
    for (const txt of ['LAP', 'S1', 'S2', 'S3']) {
      const title = document.createElement('span')
      title.textContent = txt
      table.append(title)
    }
    const splits = this.sectors.history
    for (const [i, time] of splits.entries()) {
      if (i % 3 === 0) {
        const lap = document.createElement('b')
        lap.textContent = String(1 + i / 3)
        table.append(lap)
      }
      const cell = document.createElement('b')
      cell.textContent = time.toFixed(3)
      cell.classList.toggle('quickest', time < splits[(i + 3) % splits.length])
      table.append(cell)
    }
  }
}

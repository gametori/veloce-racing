import { keyName, layout, presets, rebind, type Action } from '../input/controls'
import { readPreferences, savePreferences, type Preferences } from '../app/preferences'
import { element, label } from './hud'

const select = (name: string) => element<HTMLSelectElement>(name)
const line = element<HTMLInputElement>('racing-line')
const levels = document.querySelectorAll<HTMLButtonElement>('[data-level]')
const bindings = document.querySelectorAll<HTMLButtonElement>('[data-control]')
const challenge = {
  easy: '상대가 여유 있게 감속합니다. 코스 익히기에 적합합니다.',
  medium: '상대가 코너 탈출과 직선 가속에서 적극적으로 경쟁합니다.',
  hard: '상대가 더 늦게 제동하고 빠르게 코너를 빠져나갑니다.',
}

export class Options {
  readonly prefs = readPreferences()
  private capture?: Action
  private racing = false

  constructor(private onChange: () => void) {
    for (const level of levels)
      level.onclick = () => {
        this.prefs.difficulty = level.dataset.level as Preferences['difficulty']
        this.apply()
      }
    for (const id of ['difficulty', 'pov', 'quality'] as const) {
      select(id).onchange = () => {
        Object.assign(this.prefs, { [id]: select(id).value })
        this.apply()
      }
    }
    line.onchange = () => this.toggleLine()
    select('layout').onchange = () => {
      const preset = select('layout').value as keyof typeof presets
      this.prefs.keys = { ...presets[preset] }
      this.apply()
    }
    for (const key of bindings) {
      key.onclick = () => {
        const action = key.dataset.control as Action
        this.capture = this.capture === action ? undefined : action
        this.refresh()
      }
      key.onblur = () => this.cancel()
    }
    this.refresh()
  }

  open(racing: boolean) {
    this.racing = racing
    this.refresh()
  }

  cancel() {
    if (!this.capture) return
    this.capture = undefined
    this.refresh()
  }

  keydown(e: KeyboardEvent) {
    if (!this.capture || e.code === 'Tab') return false
    e.preventDefault()
    if (e.code === 'Escape') this.cancel()
    else if (!e.repeat && rebind(this.prefs.keys, this.capture, e.code)) this.apply()
    else label('binding-hint', '사용 중이거나 지정할 수 없는 키입니다. 다른 키를 눌러 주세요.')
    return true
  }

  toggleLine() {
    this.prefs.line = !this.prefs.line
    this.apply()
  }

  switchView() {
    this.prefs.pov = this.prefs.pov === 'onboard' ? 'chase' : 'onboard'
    this.apply()
  }

  private apply() {
    this.capture = undefined
    this.refresh()
    savePreferences(this.prefs)
    this.onChange()
  }

  private refresh() {
    const { difficulty, pov, quality, keys } = this.prefs
    line.checked = this.prefs.line
    select('difficulty').value = difficulty
    select('difficulty').disabled = this.racing
    select('pov').value = pov
    select('quality').value = quality
    select('layout').value = layout(keys)
    label('difficulty-hint', this.racing ? '난이도는 메인 메뉴에서 변경할 수 있습니다.' : challenge[difficulty])
    for (const level of levels) level.setAttribute('aria-pressed', String(level.dataset.level === difficulty))
    for (const key of bindings) {
      const action = key.dataset.control as Action
      key.setAttribute('aria-pressed', String(this.capture === action))
      key.querySelector('kbd')!.textContent = this.capture === action ? '…' : keyName(keys[action])
    }
    const hint = layout(keys) === 'split' ? '방향키와 WASD도 지원합니다. ' : ''
    label(
      'binding-hint',
      this.capture ? '사용할 키를 누르세요. Esc로 취소합니다.' : hint + '버튼을 눌러 키를 바꾸세요.'
    )
    document.body.dataset.pov = pov
    label('camera-name', pov === 'chase' ? '3인칭' : '1인칭')
    element('camera-btn').setAttribute('aria-label', pov === 'chase' ? '1인칭으로 전환' : '3인칭으로 전환')
  }
}

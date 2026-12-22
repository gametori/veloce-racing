export const actions = ['gas', 'brake', 'left', 'right'] as const
export type Action = (typeof actions)[number]
export type Bindings = Record<Action, string>
export const presets = {
  split: { gas: 'KeyX', brake: 'KeyZ', left: 'ArrowLeft', right: 'ArrowRight' },
  formula: { gas: 'KeyA', brake: 'KeyZ', left: 'Comma', right: 'Period' },
  classic: { gas: 'KeyW', brake: 'KeyS', left: 'KeyA', right: 'KeyD' },
} satisfies Record<string, Bindings>
const arrows: Bindings = { gas: 'ArrowUp', brake: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' }
const symbols: Record<string, string> = {
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Comma: ',',
  Period: '.',
  Slash: '/',
  Semicolon: ';',
  BracketLeft: '[',
  BracketRight: ']',
}
export function keyName(code: string) {
  return symbols[code] ?? code.replace(/^(Key|Digit)/, '')
}
export function valid(code: unknown): code is string {
  return (
    typeof code === 'string' &&
    (/^(Key[A-Z]|Digit[0-9])$/.test(code) || Object.hasOwn(symbols, code)) &&
    !/^Key[CFMLR]$/.test(code)
  )
}
export function rebind(keys: Bindings, action: Action, code: string) {
  if (!valid(code) || actions.some((k) => k !== action && keys[k] === code)) return false
  keys[action] = code
  return true
}
export function layout(keys: Bindings) {
  return (
    (Object.keys(presets) as (keyof typeof presets)[]).find((k) =>
      actions.every((action) => presets[k][action] === keys[action])
    ) ?? 'custom'
  )
}
export function controls(held: Set<string>, keys: Bindings) {
  const standard = actions.every((action) => keys[action] === presets.split[action])
  function down(action: Action) {
    return held.has(keys[action]) || (standard && (held.has(arrows[action]) || held.has(presets.classic[action])))
  }
  return { steer: Number(down('right')) - Number(down('left')), gas: down('gas'), brake: down('brake') }
}

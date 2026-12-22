import type { Difficulty } from '../simulation/race'
import { actions, presets, valid, type Bindings } from '../input/controls'

export type Preferences = {
  keys: Bindings
  difficulty: Difficulty
  line: boolean
  pov: 'chase' | 'onboard'
  quality: 'auto' | 'high' | 'low'
}
export function preferences(raw: string | null): Preferences {
  const result: Preferences = {
    keys: { ...presets.split },
    difficulty: 'medium',
    line: true,
    pov: 'chase',
    quality: 'auto',
  }
  try {
    const saved = JSON.parse(raw ?? 'null')
    if (saved?.difficulty === 'easy' || saved?.difficulty === 'hard') result.difficulty = saved.difficulty
    result.line = saved?.line !== false
    if (saved?.quality === 'high' || saved?.quality === 'low') result.quality = saved.quality
    if (saved?.pov === 'onboard') result.pov = saved.pov
    if (
      saved?.keys &&
      actions.every((k) => valid(saved.keys[k])) &&
      new Set(actions.map((k) => saved.keys[k])).size === actions.length
    ) {
      for (const k of actions) result.keys[k] = saved.keys[k]
    }
  } catch {
    /* Corrupt preferences can be replaced from Settings. */
  }
  return result
}
export const preferenceKey = 'veloce:driver:v1'
export function readPreferences() {
  try {
    return preferences(localStorage.getItem(preferenceKey))
  } catch {
    return preferences(null)
  }
}
export function savePreferences(prefs: Preferences) {
  try {
    localStorage.setItem(preferenceKey, JSON.stringify(prefs))
  } catch {
    /* Keep in memory when storage is unavailable. */
  }
}

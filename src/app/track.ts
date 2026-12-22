import { tracks, type Track } from '../simulation/track'

export function trackFor(search: string): Track {
  const id = new URLSearchParams(search).get('track')
  return tracks.find((track) => track.id === id) ?? tracks[0]
}

export const activeTrack = trackFor(typeof location === 'undefined' ? '' : location.search)
export const { length: LENGTH, sample } = activeTrack

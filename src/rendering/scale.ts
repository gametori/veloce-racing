export function adjustScale(scale: number, milliseconds: number) {
  if (milliseconds > 21) return Math.max(0.6, scale - 0.15)
  if (milliseconds < 16 || (scale < 1 && milliseconds < 18)) return Math.min(1.5, scale + 0.1)
  return scale
}

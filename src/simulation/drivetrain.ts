// Road speed in m/s at the rev limit, shared by the HUD and the engine.
const redlines = [24, 35, 46, 57, 67, 76, 83, 90]
export const TOP_GEAR_REDLINE = redlines[redlines.length - 1]

export function drivetrain(speed: number) {
  const v = Math.max(0, speed)
  let index = 0
  while (index < redlines.length - 1 && v >= redlines[index]) index++
  const ratio = Math.min(1, v / redlines[index])
  // The clutch slips at launch, keeping the engine above idle.
  return { gear: index + 1, rpm: index === 0 ? 0.24 + 0.76 * ratio : ratio }
}

import { metric } from './decision.js'

// Only rank combinations already checked against the user's constraints and locks.
export function gameUpgrade(list, current, limit, o) {
  if (o.use !== 0 || limit <= o.budget || !metric(current, o)) return null
  const initial = metric(current, o)
  let best = null
  for (const option of list) {
    if (option.cost > limit) continue
    const fps = metric(option.parts, o)
    if (fps <= initial) continue
    if (!best || fps > best.fps || (fps === best.fps && option.cost < best.cost)) best = { ...option, fps }
  }
  return best
}

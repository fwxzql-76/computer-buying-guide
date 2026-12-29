// Parameter count is in billions. Use decimal GB for both weight estimate and user reserve.
export function estimateWeights(billions, bits, extra, inventory) {
  if (
    !Number.isFinite(billions) ||
    billions <= 0 ||
    billions > 1000 ||
    ![4, 8, 16, 32].includes(bits) ||
    !Number.isFinite(extra) ||
    extra < 0 ||
    extra > 128
  )
    return null
  const weights = (billions * bits) / 8
  const minimum = Math.ceil((weights + extra) * 100) / 100
  const tiers = [
    ...new Set(
      inventory
        .filter(
          (x) =>
            x.verified && x.auto !== false && !x.used && x.price > 0 && x.cat === 'gpu' && x.vram >= minimum
        )
        .map((x) => x.vram)
    ),
  ].sort((a, b) => a - b)
  return { weights, minimum, tier: tiers[0] ?? null }
}

/** Lines fromA up to toA of the one text, in whose place the other has its
    lines fromB up to toB. Counted from 0; either side may be empty. */
export interface LineHunk { fromA: number; toA: number; fromB: number; toB: number }

/** Past this many single-line steps two stretches with no line of their own in
    common are called one change, which is what a reader would call them. */
const STEP_LIMIT = 400

/**
 * Where two texts differ, line by line.
 *
 * Lines that stand once in each text are matched first, and what lies between
 * them is compared by itself, as Git's patience diff does it: in prose the
 * blank lines are all alike, and matching those first pairs a paragraph with
 * its neighbour's gap. It is also what keeps a large document quick.
 */
export function diffLines(a: readonly string[], b: readonly string[]): LineHunk[] {
  const hunks: LineHunk[] = []
  const add = (fromA: number, toA: number, fromB: number, toB: number) => {
    const last = hunks.at(-1)
    if (last && last.toA === fromA && last.toB === fromB) {
      last.toA = toA
      last.toB = toB
    } else hunks.push({ fromA, toA, fromB, toB })
  }
  const compare = (fromA: number, toA: number, fromB: number, toB: number) => {
    while (fromA < toA && fromB < toB && a[fromA] === b[fromB]) { fromA += 1; fromB += 1 }
    while (fromA < toA && fromB < toB && a[toA - 1] === b[toB - 1]) { toA -= 1; toB -= 1 }
    if (fromA === toA && fromB === toB) return
    if (fromA === toA || fromB === toB) return add(fromA, toA, fromB, toB)
    const shared = sharedOnce(a, b, fromA, toA, fromB, toB)
    if (!shared.length) return stepByStep(a, b, fromA, toA, fromB, toB, add)
    let [atA, atB] = [fromA, fromB]
    for (const [inA, inB] of shared) {
      compare(atA, inA, atB, inB)
      atA = inA + 1
      atB = inB + 1
    }
    compare(atA, toA, atB, toB)
  }
  compare(0, a.length, 0, b.length)
  return hunks
}

/** The lines standing once in each stretch, as pairs of line numbers: the
    longest run of them that is in the same order in both. */
function sharedOnce(a: readonly string[], b: readonly string[], fromA: number, toA: number, fromB: number, toB: number) {
  const seen = new Map<string, { inA: number; inB: number }>()
  for (let at = fromA; at < toA; at += 1) seen.set(a[at], { inA: seen.has(a[at]) ? -1 : at, inB: -1 })
  for (let at = fromB; at < toB; at += 1) {
    const line = seen.get(b[at])
    if (line) line.inB = line.inB === -1 ? at : -2
  }
  // In a's order; the longest increasing run of b's, by patience sorting.
  const pairs = [...seen.values()].filter(({ inA, inB }) => inA >= 0 && inB >= 0)
  const piles: number[] = []
  const before: number[] = []
  pairs.forEach(({ inB }, index) => {
    let [low, high] = [0, piles.length]
    while (low < high) {
      const middle = (low + high) >> 1
      if (pairs[piles[middle]].inB < inB) low = middle + 1
      else high = middle
    }
    before[index] = low ? piles[low - 1] : -1
    piles[low] = index
  })
  const run: [number, number][] = []
  for (let index = piles.at(-1) ?? -1; index >= 0; index = before[index]) run.push([pairs[index].inA, pairs[index].inB])
  return run.reverse()
}

/** Myers' shortest edit, for a stretch whose lines all repeat. */
function stepByStep(
  a: readonly string[], b: readonly string[], fromA: number, toA: number, fromB: number, toB: number,
  add: (fromA: number, toA: number, fromB: number, toB: number) => void,
) {
  const [sizeA, sizeB] = [toA - fromA, toB - fromB]
  const limit = Math.min(STEP_LIMIT, sizeA + sizeB)
  const reach = new Int32Array(2 * limit + 3)
  const middle = limit + 1
  const steps: Int32Array[] = []
  for (let step = 0; step <= limit; step += 1) {
    steps.push(reach.slice())
    for (let k = -step; k <= step; k += 2) {
      const down = k === -step || (k !== step && reach[middle + k - 1] < reach[middle + k + 1])
      let x = down ? reach[middle + k + 1] : reach[middle + k - 1] + 1
      while (x < sizeA && x - k < sizeB && a[fromA + x] === b[fromB + x - k]) x += 1
      reach[middle + k] = x
      if (x < sizeA || x - k < sizeB) continue
      // Back along the way it came, then told from the start.
      const taken: [number, number, number, number][] = []
      let atK = k
      for (let back = step; back > 0; back -= 1) {
        const then = steps[back]
        const wasDown = atK === -back || (atK !== back && then[middle + atK - 1] < then[middle + atK + 1])
        const fromK = wasDown ? atK + 1 : atK - 1
        const fromX = then[middle + fromK]
        const y = fromX - fromK
        taken.push(wasDown ? [fromX, fromX, y, y + 1] : [fromX, fromX + 1, y, y])
        atK = fromK
      }
      for (const [x0, x1, y0, y1] of taken.reverse()) add(fromA + x0, fromA + x1, fromB + y0, fromB + y1)
      return
    }
  }
  add(fromA, toA, fromB, toB)
}

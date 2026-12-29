/** One thing done by the reader, another program or the disk. The numbers pick
    among what there is when it is done, so a list with some taken out still runs. */
export interface Step { does: string; a: number; b: number; wait: number; early?: boolean }

const weights: Record<string, number> = {
  type: 10, erase: 2, undo: 3, redo: 1, tab: 6, open: 3, close: 2, closeAll: 1, reopen: 1, quit: 1, folder: 1, save: 2,
  rename: 2, relocate: 2, trash: 1, clash: 8, answer: 16, guard: 2,
  edit: 7, rewrite: 2, trim: 2, remove: 1, move: 2, remake: 1, agent: 3, focus: 2,
  putBack: 1, unplug: 1, plug: 4,
  slow: 3, quick: 3, fail: 1, well: 3, settle: 1, crash: 1, cut: 1,
}
/** A drive that stops answering, is waited for, and answers again, and a program
    that rests while it writes. Apart, so the seeds without them go on giving the
    steps they always have. */
const stuck: Record<string, number> = { hang: 3, midway: 3, endure: 5, answers: 4, pieces: 3 }
const kindsIn = (all: Record<string, number>) => Object.entries(all).flatMap(([kind, weight]) => Array<string>(weight).fill(kind))
const waits = [0, 0, 0, 40, 200, 900, 1700, 4500]

export function stepsFrom(seed: number, length: number, withStuck = false): Step[] {
  const kinds = kindsIn(withStuck ? { ...weights, ...stuck } : weights)
  let state = seed * 7919 + 17
  const random = (below: number) => (state = (state * 48271) % 2147483647) % below
  return Array.from({ length }, () => ({
    does: kinds[random(kinds.length)], a: random(1000), b: random(1000), wait: waits[random(waits.length)],
    ...(random(4) === 0 ? { early: true } : {}),
  }))
}

/** The shortest list that still goes wrong, by leaving out what can be. */
export async function shortest(steps: readonly Step[], wrong: (steps: readonly Step[]) => Promise<unknown>): Promise<Step[]> {
  let left = [...steps]
  for (let size = Math.ceil(left.length / 2); size >= 1; size = size === 1 ? 0 : Math.ceil(size / 2)) {
    for (let at = 0; at < left.length;) {
      const without = [...left.slice(0, at), ...left.slice(at + size)]
      if (await wrong(without)) left = without
      else at += size
    }
  }
  for (const [index, step] of left.entries()) for (const wait of [0, 40, 900]) {
    const plainer = left.map((it, at) => at === index ? { ...step, wait, early: undefined } : it)
    if (wait < step.wait && await wrong(plainer)) { left = plainer; break }
  }
  return left
}

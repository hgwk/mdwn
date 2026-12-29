// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { shortest, stepsFrom } from "./mixed-steps.test-support"
import { runMixedUse } from "./mixed-use.test-support"
import { resetBindings } from "./use-workspace.test-support"

beforeEach(() => { vi.useFakeTimers(); resetBindings() })
afterEach(() => vi.useRealTimers())

/** The same few each time. MIXED_USE=1000,3000,150 runs those seeds instead,
    of that many steps each, and MIXED_USE_STUCK=0 leaves out the drive that stops
    answering and the program that rests while it writes. */
const withStuck = process.env.MIXED_USE_STUCK !== "0"
const [first, end, length] = (process.env.MIXED_USE ?? "1,16,40").split(",").map(Number)

describe("what the reader wrote, through everything at once", () => {
  it.each([["the window's hooks", false], ["the editor too", true]] as const)("is never lost, and nobody else's is written over: %s", async (_, editing) => {
    const run = (steps: Parameters<typeof runMixedUse>[0]) => runMixedUse(steps, editing)
    for (let seed = first; seed < end; seed += 1) {
      const steps = stepsFrom(seed, length, withStuck)
      const wrong = await run(steps)
      if (wrong) expect.fail(`seed ${seed}: ${wrong}\nand the shortest way there: ${JSON.stringify(await shortest(steps, run))}`)
    }
  }, process.env.MIXED_USE ? 600_000 : 30_000)
})

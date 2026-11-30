// Desktop plan usage pushed to the coordinator.

import { describe, expect, test } from "bun:test"
import { Effect, Fiber, Stream } from "effect"
import { makeUsageSync } from "../src/main/coordinator/usage.ts"
import type { UsageShape } from "../src/main/usage/Usage.ts"
import type { Command } from "../src/shared/coordinator.ts"
import type { Usage } from "../src/shared/usage.ts"

const usageAt = (percent: number): Usage => ({
  limits: [{ kind: "session", label: "Session", percent, resetsAt: "2026-01-01T05:00:00Z" }],
  fetchedAt: 1767225600000,
})

const service = (current: Usage, later: ReadonlyArray<Usage> = []): UsageShape => ({
  get: Effect.succeed(current),
  refresh: () => Effect.succeed(current),
  changes: Effect.succeed(Stream.fromIterable(later)),
})

const recorder = () => {
  const sent: Array<Command> = []
  const send = async (c: Command) => {
    sent.push(c)
    return {}
  }
  return { sent, send }
}

describe("makeUsageSync", () => {
  test("pushes the current usage", async () => {
    const { sent, send } = recorder()
    await Effect.runPromise(makeUsageSync(service(usageAt(42)), send).pushCurrent)
    expect(sent).toEqual([{ method: "usage", usage: usageAt(42) }])
  })

  test("pushes every change", async () => {
    const { sent, send } = recorder()
    const sync = makeUsageSync(service(usageAt(1), [usageAt(10), usageAt(20)]), send)
    await Effect.runPromise(Effect.scoped(sync.follow.pipe(Effect.flatMap(Fiber.join))))
    expect(sent).toEqual([{ method: "usage", usage: usageAt(10) }, { method: "usage", usage: usageAt(20) }])
  })

  test("ignores a disconnected coordinator", async () => {
    const sync = makeUsageSync(service(usageAt(5)), () => Promise.reject(new Error("coordinator is not connected")))
    await Effect.runPromise(sync.pushCurrent)
  })
})

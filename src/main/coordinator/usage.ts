// Pushes the desktop's plan usage to the coordinator for phones.

import { Effect, Stream } from "effect"
import type { Command } from "../../shared/coordinator.ts"
import type { Json } from "../../shared/json.ts"
import type { Usage } from "../../shared/usage.ts"
import type { UsageShape } from "../usage/Usage.ts"

export const makeUsageSync = (usage: UsageShape, send: (command: Command) => Promise<Json>) => {
  // Dropped while disconnected; connecting pushes again
  const push = (current: Usage) => Effect.tryPromise(() => send({ method: "usage", usage: current })).pipe(Effect.ignore)

  return {
    pushCurrent: usage.get.pipe(Effect.flatMap(push)),
    follow: usage.changes.pipe(
      Effect.flatMap((changes) => Stream.runForEach(changes, push)),
      Effect.forkScoped,
    ),
  }
}

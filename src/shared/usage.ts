// Plan usage, same numbers as /usage.

import { Schema } from "effect"

export const UsageLimit = Schema.Struct({
  kind: Schema.String,
  label: Schema.String,
  percent: Schema.Number,
  resetsAt: Schema.NullOr(Schema.String),
})
export type UsageLimit = typeof UsageLimit.Type

export const Usage = Schema.Struct({
  limits: Schema.Array(UsageLimit),
  // Epoch ms; 0 before any fetch
  fetchedAt: Schema.Number,
})
export type Usage = typeof Usage.Type

// Version tagged with a hash of the coordinator bundle.

import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"

// Same file on both sides; a rebuilt bundle no longer matches a running coordinator
export const buildVersion = (version: string, coordinatorScript: string) => {
  try {
    const hash = createHash("sha256").update(readFileSync(coordinatorScript)).digest("hex").slice(0, 8)
    return `${version}+${hash}`
  } catch {
    return version
  }
}

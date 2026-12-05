import { afterAll, describe, expect, test } from "bun:test"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { imagesOf } from "../src/main/chat/content.ts"
import { StreamNormalizer } from "../src/main/chat/normalize.ts"
import { removeToolImages, toolImageSaver } from "../src/coordinator/toolImages.ts"
import { asDirPath, asSessionId } from "../src/shared/ids.ts"
import { asBase64 } from "../src/shared/images.ts"
import type { Json, JsonObject } from "../src/shared/json.ts"

const PNG = asBase64(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString("base64"))
const dir = asDirPath(fs.mkdtempSync(path.join(os.tmpdir(), "tool-images-")))
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

const result = (content: ReadonlyArray<Json>): JsonObject => ({
  type: "user",
  message: { content: [{ type: "tool_result", tool_use_id: "toolu_1", content }] },
})

describe("imagesOf", () => {
  test("keeps base64 images with a supported type only", () => {
    const content: Json = [
      { type: "text", text: "Took a screenshot" },
      { type: "image", source: { type: "base64", media_type: "image/png", data: PNG } },
      { type: "image", source: { type: "base64", media_type: "image/tiff", data: PNG } },
      { type: "image", source: { type: "url", url: "https://example.com/a.png" } },
    ]
    expect(imagesOf(content)).toEqual([{ mediaType: "image/png", data: PNG }])
  })
})

describe("tool result images", () => {
  test("are saved per session and listed on the tool end event, without inline data", () => {
    const session = asSessionId("s1")
    const normalizer = new StreamNormalizer(null, toolImageSaver(dir, session))
    const [event] = normalizer.handle(result([{ type: "text", text: "ok" }, { type: "image", source: { type: "base64", media_type: "image/png", data: PNG } }]))
    expect(event).toMatchObject({ kind: "tool-end", content: "ok", images: [path.join(dir, "s1", "toolu_1-1.png")] })
    expect(fs.readFileSync(path.join(dir, "s1", "toolu_1-1.png")).toString("base64")).toBe(PNG)
    removeToolImages(dir, session)
    expect(fs.existsSync(path.join(dir, "s1"))).toBe(false)
  })

  test("text only results carry no images", () => {
    const [event] = new StreamNormalizer(null).handle(result([{ type: "text", text: "ok" }]))
    expect(event).toMatchObject({ kind: "tool-end", images: [] })
  })
})

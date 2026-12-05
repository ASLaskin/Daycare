// Tool result images saved per session, so chats can show them.

import { mkdirSync, rmSync, writeFileSync } from "node:fs"
import path from "node:path"
import type { SaveToolImages } from "../main/chat/normalize.ts"
import { asDirPath, asFilePath, type DirPath, type SessionId } from "../shared/ids.ts"
import type { ImageMediaType } from "../shared/images.ts"

const EXTENSIONS: Record<ImageMediaType, string> = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp" }

export const toolImagesDir = (dataDir: string): DirPath => asDirPath(path.join(dataDir, "attachments", "tool-images"))

const folderOf = (dir: DirPath, session: SessionId) => path.join(dir, session.replace(/[^\w-]/g, "_"))

export const toolImageSaver =
  (dir: DirPath, session: SessionId): SaveToolImages =>
  (toolUseId, images) => {
    const folder = folderOf(dir, session)
    const stem = toolUseId.replace(/[^\w-]/g, "_")
    try {
      mkdirSync(folder, { recursive: true, mode: 0o700 })
      return images.map((image, i) => {
        const file = path.join(folder, `${stem}-${i + 1}.${EXTENSIONS[image.mediaType]}`)
        writeFileSync(file, Buffer.from(image.data, "base64"), { mode: 0o600 })
        return asFilePath(file)
      })
    } catch (e) {
      console.error(`tool images ${session}: ${e instanceof Error ? e.message : String(e)}`)
      return []
    }
  }

export const removeToolImages = (dir: DirPath, session: SessionId) => rmSync(folderOf(dir, session), { recursive: true, force: true })

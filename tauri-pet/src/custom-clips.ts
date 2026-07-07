import { convertFileSrc } from '@tauri-apps/api/core'
import { getCustomClips } from '@ipc/tauri-bridge'

export type CustomClipMap = Record<string, string>

export async function loadCustomClipMap(): Promise<CustomClipMap> {
  const clips = await getCustomClips()
  const map: CustomClipMap = {}
  for (const [id, absPath] of Object.entries(clips)) {
    map[id] = convertFileSrc(absPath)
  }
  return map
}

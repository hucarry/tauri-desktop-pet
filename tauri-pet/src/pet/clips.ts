/** Vite indexes filenames only. The videos stay in public and load on demand. */
const builtinPaths = new Set(
  Object.keys(import.meta.glob('/public/assets/{clips,bridges}/*.webm')).map(path =>
    path.slice('/public'.length),
  ),
)

export function hasBuiltinClip(path: string): boolean {
  return builtinPaths.has(path)
}

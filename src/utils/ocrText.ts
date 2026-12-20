/** 按图片相对路径分段合并 OCR，便于多图检索与覆盖更新 */

const SEGMENT_RE = /^---\s*(.+?)\s*---\s*\n?/gm

export function upsertOcrSegment(
  existing: string | null | undefined,
  imagePath: string,
  text: string
): string {
  const key = imagePath.replace(/\\/g, '/').trim()
  const map = parseOcrSegments(existing)
  const trimmed = text.trim()
  if (trimmed) {
    map.set(key, trimmed)
  } else {
    map.delete(key)
  }
  return serializeOcrSegments(map)
}

export function removeOcrSegment(
  existing: string | null | undefined,
  imagePath: string
): string | null {
  const key = imagePath.replace(/\\/g, '/').trim()
  const map = parseOcrSegments(existing)
  if (!map.has(key) && !existing?.trim()) {
    return existing ?? null
  }
  map.delete(key)
  const next = serializeOcrSegments(map)
  return next || null
}

export function parseOcrSegments(
  existing: string | null | undefined
): Map<string, string> {
  const map = new Map<string, string>()
  const raw = (existing || '').trim()
  if (!raw) return map

  if (!raw.includes('---')) {
    map.set('_legacy', raw)
    return map
  }

  const parts = raw.split(SEGMENT_RE)
  // split with capture: [pre, path1, body1, path2, body2, ...]
  for (let i = 1; i < parts.length; i += 2) {
    const pathKey = (parts[i] || '').replace(/\\/g, '/').trim()
    const body = (parts[i + 1] || '').trim()
    if (pathKey && body) {
      map.set(pathKey, body)
    }
  }

  if (map.size === 0 && raw) {
    map.set('_legacy', raw)
  }
  return map
}

export function serializeOcrSegments(map: Map<string, string>): string {
  const chunks: string[] = []
  for (const [key, body] of map) {
    if (key === '_legacy') {
      chunks.push(body)
      continue
    }
    chunks.push(`--- ${key} ---\n${body}`)
  }
  return chunks.join('\n\n')
}

export function flattenOcrText(existing: string | null | undefined): string {
  const map = parseOcrSegments(existing)
  return [...map.values()].join('\n\n').trim()
}

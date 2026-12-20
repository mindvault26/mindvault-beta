/** Escape % _ \ for SQLite LIKE ... ESCAPE '\' */
export function escapeLikePattern(raw: string): string {
  return raw.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_')
}

export function toLikeParam(keyword: string): string {
  return `%${escapeLikePattern(keyword)}%`
}

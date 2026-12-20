function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

/** 将抓取到的纯文本拆成可读段落 */
export function splitPlainTextToParagraphs(text: string): string[] {
  const normalized = text.replace(/\r\n/g, '\n').trim()
  if (!normalized) return []

  if (normalized.includes('\n\n')) {
    return normalized
      .split(/\n{2,}/)
      .map((p) => p.replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim())
      .filter(Boolean)
  }

  if (normalized.includes('\n')) {
    return normalized
      .split(/\n+/)
      .map((p) => p.replace(/\s+/g, ' ').trim())
      .filter(Boolean)
  }

  const sentences = normalized
    .split(/(?<=[。！？!?；;])\s+|(?<=[。！？!?])\s*(?=[\u4e00-\u9fffA-Z「『【])/)
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean)

  if (sentences.length <= 1) {
    return chunkLongText(normalized)
  }

  const paragraphs: string[] = []
  let current = ''

  for (const sentence of sentences) {
    const next = current ? `${current} ${sentence}` : sentence
    if (next.length > 280 && current) {
      paragraphs.push(current)
      current = sentence
    } else {
      current = next
    }
  }

  if (current) paragraphs.push(current)
  return paragraphs.length ? paragraphs : chunkLongText(normalized)
}

function chunkLongText(text: string): string[] {
  if (text.length <= 320) return [text]

  const chunks: string[] = []
  let rest = text

  while (rest.length > 320) {
    const slice = rest.slice(0, 320)
    const breakAt = Math.max(
      slice.lastIndexOf('。'),
      slice.lastIndexOf('！'),
      slice.lastIndexOf('？'),
      slice.lastIndexOf('.'),
      slice.lastIndexOf(' '),
      slice.lastIndexOf('，')
    )
    const cut = breakAt > 80 ? breakAt + 1 : 320
    chunks.push(rest.slice(0, cut).trim())
    rest = rest.slice(cut).trim()
  }

  if (rest) chunks.push(rest)
  return chunks.filter(Boolean)
}

export function formatPlainTextToHtml(text: string): string {
  const paragraphs = splitPlainTextToParagraphs(text)
  if (!paragraphs.length) return '<p><br></p>'
  return paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('')
}

export function plainTextFromHtml(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

import dictionary from '../data/tagDictionary.json'
import type { MaterialType } from '../types'
import { flattenOcrText } from './ocrText'

export interface TagGenInput {
  type: MaterialType
  title?: string | null
  content?: string | null
  ocrText?: string | null
  webTitle?: string | null
}

const MIN_TAGS = 3
const MAX_TAGS = 5

function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
}

function buildSearchText(input: TagGenInput): string {
  const parts = [
    input.title || '',
    stripHtml(input.content || ''),
    flattenOcrText(input.ocrText),
    input.webTitle || ''
  ]
  return parts.join(' ').toLowerCase()
}

function tokenize(text: string): string[] {
  const tokens: string[] = []
  const cn = text.match(/[\u4e00-\u9fff]{2,}/g) || []
  tokens.push(...cn)
  const en = text.match(/[a-z0-9]{3,}/gi) || []
  tokens.push(...en.map((w) => w.toLowerCase()))
  return tokens.filter((t) => !(dictionary.stopWords as string[]).includes(t))
}

export function suggestAutoTags(input: TagGenInput): string[] {
  const scores: Record<string, number> = {}
  const text = buildSearchText(input)
  const tokens = tokenize(text)

  const typeSeeds = (dictionary.typeSeeds as Record<string, string[]>)[input.type] || []
  for (const seed of typeSeeds) {
    scores[seed] = (scores[seed] || 0) + 2
  }

  for (const [tag, keywords] of Object.entries(dictionary.tags as Record<string, string[]>)) {
    for (const keyword of keywords) {
      const key = keyword.toLowerCase()
      if (text.includes(key)) {
        scores[tag] = (scores[tag] || 0) + 1
      }
    }
  }

  for (const token of tokens) {
    for (const [tag, keywords] of Object.entries(dictionary.tags as Record<string, string[]>)) {
      if (keywords.some((k) => k.toLowerCase() === token || token.includes(k.toLowerCase()))) {
        scores[tag] = (scores[tag] || 0) + 0.5
      }
    }
  }

  const ranked = Object.entries(scores)
    .filter(([, score]) => score > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([tag]) => tag)

  if (ranked.length >= MIN_TAGS) {
    return ranked.slice(0, MAX_TAGS)
  }

  const fallback = [...ranked]
  for (const seed of typeSeeds) {
    if (!fallback.includes(seed)) fallback.push(seed)
    if (fallback.length >= MIN_TAGS) break
  }
  return fallback.slice(0, MAX_TAGS)
}

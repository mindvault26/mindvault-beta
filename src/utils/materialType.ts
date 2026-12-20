import type { Material, MaterialType } from '../types'

const TYPE_LABELS: Record<MaterialType, string> = {
  text: '文字',
  image: '图片',
  audio: '语音',
  web: '网页',
  mixed: '混合'
}

const TYPE_BADGE_CLASS: Record<MaterialType, string> = {
  text: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
  image: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
  audio: 'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300',
  web: 'bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300',
  mixed: 'bg-gray-200 text-gray-700 dark:bg-gray-700 dark:text-gray-200'
}

export function getTypeLabel(type: MaterialType | string): string {
  return TYPE_LABELS[type as MaterialType] ?? '素材'
}

export function getTypeBadgeClass(type: MaterialType | string): string {
  return TYPE_BADGE_CLASS[type as MaterialType] ?? TYPE_BADGE_CLASS.mixed
}

export function buildCardSummary(material: Material): string {
  const text = material.content?.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
  if (text) {
    return text.length > 50 ? `${text.slice(0, 50)}…` : text
  }
  if (material.web_title) {
    return material.web_title.length > 50 ? `${material.web_title.slice(0, 50)}…` : material.web_title
  }
  switch (material.type) {
    case 'image':
      return '图片素材'
    case 'audio':
      return '语音素材'
    case 'web':
      return '网页收藏'
    case 'mixed':
      return '混合素材'
    default:
      return '无内容'
  }
}

export function stripHtml(html: string | null | undefined): string {
  if (!html) return ''
  return html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
}

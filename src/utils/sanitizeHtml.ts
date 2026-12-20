/**
 * 对写入 Quill 编辑器的笔记 HTML 做白名单清洗。
 * 防止数据库中被篡改或外部来源的内容带事件属性 / script / javascript: 链接造成 XSS。
 */

const ALLOWED_TAGS = new Set([
  'P',
  'BR',
  'DIV',
  'SPAN',
  'STRONG',
  'B',
  'EM',
  'I',
  'U',
  'S',
  'STRIKE',
  'H1',
  'H2',
  'H3',
  'H4',
  'OL',
  'UL',
  'LI',
  'A',
  'IMG',
  'BLOCKQUOTE',
  'PRE',
  'CODE',
  'SUB',
  'SUP',
  'HR'
])

const DROP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'IFRAME',
  'FRAME',
  'FRAMESET',
  'OBJECT',
  'EMBED',
  'LINK',
  'META',
  'BASE',
  'FORM',
  'INPUT',
  'BUTTON',
  'TEXTAREA',
  'SELECT',
  'OPTION',
  'SVG',
  'MATH',
  'VIDEO',
  'AUDIO',
  'SOURCE',
  'TRACK',
  'CANVAS',
  'TEMPLATE',
  'NOSCRIPT'
])

const ALLOWED_ATTRS: Record<string, Set<string>> = {
  A: new Set(['href', 'title', 'target', 'rel']),
  IMG: new Set(['src', 'alt', 'title', 'width', 'height']),
  SPAN: new Set(['contenteditable']),
  LI: new Set(['data-list']),
  '*': new Set(['class'])
}

function sanitizeClass(value: string) {
  const tokens = value
    .split(/\s+/)
    .filter((token) => /^ql-[a-z0-9-]+$/i.test(token))
  return tokens.join(' ')
}

function isSafeUrl(raw: string, tag: string, attr: string) {
  const value = raw.replace(/[\u0000-\u001f\u007f]/g, '').trim()
  if (!value) return false
  if (/^(https?:\/\/|mailto:)/i.test(value)) return true
  if (tag === 'A' && attr === 'href' && value.startsWith('#')) return true
  if (
    tag === 'IMG' &&
    attr === 'src' &&
    /^(mindvault:\/\/|data:image\/(png|jpe?g|gif|webp);base64,)/i.test(value)
  ) {
    return true
  }
  return false
}

export function sanitizeNoteHtml(html: string): string {
  if (!html || typeof html !== 'string') return ''
  const doc = new DOMParser().parseFromString(`<div id="mv-root">${html}</div>`, 'text/html')
  const root = doc.getElementById('mv-root')
  if (!root) return ''

  const elements = Array.from(root.querySelectorAll('*'))
  for (const el of elements) {
    const tag = el.tagName.toUpperCase()
    if (!el.isConnected) continue

    if (!ALLOWED_TAGS.has(tag)) {
      if (DROP_TAGS.has(tag)) {
        el.remove()
        continue
      }
      const parent = el.parentNode
      if (parent) {
        while (el.firstChild) parent.insertBefore(el.firstChild, el)
        el.remove()
      }
      continue
    }

    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase()
      const allowed =
        ALLOWED_ATTRS[tag]?.has(name) || ALLOWED_ATTRS['*'].has(name) || false
      if (!allowed) {
        el.removeAttribute(attr.name)
        continue
      }
      if (name === 'class') {
        const clean = sanitizeClass(attr.value)
        if (clean) el.setAttribute('class', clean)
        else el.removeAttribute('class')
        continue
      }
      if (name === 'href' || name === 'src') {
        if (!isSafeUrl(attr.value, tag, name)) {
          el.removeAttribute(attr.name)
        }
        continue
      }
      if (name === 'contenteditable') {
        if (attr.value !== 'false' && attr.value !== 'true') el.removeAttribute(attr.name)
        continue
      }
      if (name === 'width' || name === 'height') {
        if (!/^\d{1,4}$/.test(attr.value)) el.removeAttribute(attr.name)
      }
    }

    if (tag === 'A' && el.hasAttribute('href')) {
      el.setAttribute('target', '_blank')
      el.setAttribute('rel', 'noopener noreferrer')
    }
  }

  return root.innerHTML
}

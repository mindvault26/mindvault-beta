import { BrowserWindow } from 'electron'
import { parse } from 'node-html-parser'
import { URL } from 'url'
import dns from 'dns/promises'
import net from 'net'

const TIMEOUT_MS = 25000
const MAX_HTML_BYTES = 2 * 1024 * 1024
const SPA_SETTLE_MS = 2000
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
const BROWSER_HEADERS = {
  'User-Agent': USER_AGENT,
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8'
}

export interface WebCaptureResult {
  url: string
  title: string
  description: string
  coverImage: string
  content: string
  images: string[]
}

function normalizeInputUrl(raw: string) {
  const trimmed = raw.trim()
  if (!/^https?:\/\//i.test(trimmed)) {
    throw new Error('请输入以 http:// 或 https:// 开头的完整网址')
  }
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    throw new Error('无效的 URL')
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('仅支持 http/https')
  }
  return parsed.href
}

function isPrivateIPv4(ip: string) {
  const parts = ip.split('.').map(Number)
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true
  }
  const [a, b, c] = parts
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113) ||
    a >= 224
  )
}

function isPrivateAddress(ip: string) {
  const normalized = ip.trim().toLowerCase().replace(/^\[|\]$/g, '')
  if (normalized.startsWith('::ffff:')) {
    const v4 = normalized.slice(7)
    if (net.isIPv4(v4)) return isPrivateIPv4(v4)
  }
  if (net.isIPv4(normalized)) return isPrivateIPv4(normalized)
  if (net.isIPv6(normalized)) {
    if (normalized === '::' || normalized === '::1') return true
    if (
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      normalized.startsWith('fe8') ||
      normalized.startsWith('fe9') ||
      normalized.startsWith('fea') ||
      normalized.startsWith('feb') ||
      normalized.startsWith('ff')
    ) {
      return true
    }
    return false
  }
  return true
}

/** 仅允许访问公网 http/https 地址，阻止 localhost、内网 IP 与内网域名 */
async function assertPublicHttpUrl(raw: string) {
  let parsed: URL
  try {
    parsed = new URL(raw)
  } catch {
    throw new Error('无效的 URL')
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('仅支持 http/https')
  }
  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '')
  if (!hostname) throw new Error('无效的 URL')
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('仅支持访问公网网页地址')
  }
  if (net.isIP(hostname)) {
    if (isPrivateAddress(hostname)) throw new Error('仅支持访问公网网页地址')
    return parsed
  }
  let addresses: { address: string }[]
  try {
    addresses = await dns.lookup(hostname, { all: true })
  } catch {
    throw new Error('无法解析该网址')
  }
  if (!addresses.length || addresses.some((item) => isPrivateAddress(item.address))) {
    throw new Error('仅支持访问公网网页地址')
  }
  return parsed
}

function decodeHtmlBuffer(buffer: Buffer, contentType: string | null | undefined) {
  const charsetMatch = contentType?.match(/charset=([^;\s]+)/i)
  const charset = charsetMatch?.[1]?.replace(/['"]/g, '').toLowerCase() || 'utf-8'
  try {
    return new TextDecoder(charset).decode(buffer)
  } catch {
    return buffer.toString('utf-8')
  }
}

function extractTextFromHtml(html: string) {
  const root = parse(html)
  const article =
    root.querySelector('article') ||
    root.querySelector('main') ||
    root.querySelector('.article-content') ||
    root.querySelector('.post-content') ||
    root.querySelector('#content') ||
    root.querySelector('body')
  if (!article) return ''

  const clone = parse(article.toString())
  clone.querySelectorAll('script, style, noscript, nav, footer, header, aside').forEach((el) => {
    el.remove()
  })

  let markup = clone.toString()
  markup = markup.replace(/<\/(p|div|h[1-6]|li|tr|section|article|blockquote)>/gi, '\n\n')
  markup = markup.replace(/<br\s*\/?>/gi, '\n')
  markup = markup.replace(/<[^>]+>/g, '')
  return markup
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function absolutize(baseUrl: string, src: string) {
  try {
    return new URL(src, baseUrl).href
  } catch {
    return src
  }
}

function parseHtmlToCapture(html: string, finalUrl: string): WebCaptureResult {
  const root = parse(html)
  const title =
    root.querySelector('meta[property="og:title"]')?.getAttribute('content') ||
    root.querySelector('title')?.text ||
    ''
  const description =
    root.querySelector('meta[property="og:description"]')?.getAttribute('content') ||
    root.querySelector('meta[name="description"]')?.getAttribute('content') ||
    ''
  let coverImage =
    root.querySelector('meta[property="og:image"]')?.getAttribute('content') ||
    root.querySelector('meta[name="twitter:image"]')?.getAttribute('content') ||
    root.querySelector('img')?.getAttribute('src') ||
    ''
  if (coverImage) {
    coverImage = absolutize(finalUrl, coverImage)
  }
  const content = extractTextFromHtml(html)
  return {
    url: finalUrl,
    title: title.trim() || finalUrl,
    description: description.trim(),
    coverImage: coverImage.trim(),
    content: content.trim().slice(0, 50000),
    images: []
  }
}

function mapFetchError(error: unknown) {
  if (!(error instanceof Error)) {
    return new Error('无法抓取网页，请检查网络或稍后重试')
  }
  if (error.name === 'AbortError') {
    return new Error('抓取超时，请稍后重试')
  }
  if (/redirect|too many/i.test(error.message)) {
    return new Error('页面重定向过多，请换用文章直链')
  }
  if (/fetch failed|ECONNREFUSED|ENOTFOUND|ETIMEDOUT|ECONNRESET|certificate|SSL/i.test(error.message)) {
    return new Error('无法连接该网站（可能被拦截或需登录），将尝试浏览器方式抓取')
  }
  return error
}

async function fetchHtml(url: string) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    let current = await assertPublicHttpUrl(url)
    for (let hop = 0; hop <= 5; hop += 1) {
      const res = await fetch(current.href, {
        headers: {
          ...BROWSER_HEADERS,
          Referer: current.origin + '/'
        },
        redirect: 'manual',
        signal: controller.signal
      })
      if ([301, 302, 303, 307, 308].includes(res.status)) {
        const location = res.headers.get('location')
        if (!location) throw new Error('页面重定向异常')
        if (hop === 5) throw new Error('页面重定向过多，请换用文章直链')
        current = await assertPublicHttpUrl(new URL(location, current.href).href)
        continue
      }
      if (!res.ok) {
        throw new Error(`抓取失败：HTTP ${res.status}`)
      }
      const declaredSize = Number(res.headers.get('content-length') || 0)
      if (Number.isFinite(declaredSize) && declaredSize > MAX_HTML_BYTES) {
        throw new Error('页面过大，已中止')
      }
      const buffer = Buffer.from(await res.arrayBuffer())
      if (buffer.length > MAX_HTML_BYTES) {
        throw new Error('页面过大，已中止')
      }
      const html = decodeHtmlBuffer(buffer, res.headers.get('content-type'))
      return { html, finalUrl: res.url || current.href }
    }
    throw new Error('页面重定向过多，请换用文章直链')
  } finally {
    clearTimeout(timer)
  }
}

async function captureWithFetch(url: string) {
  const { html, finalUrl } = await fetchHtml(url)
  return parseHtmlToCapture(html, finalUrl)
}

/** 内置浏览器加载，适用于 fetch 被拦或需 JS 渲染的页面 */
async function captureWithBrowser(url: string): Promise<WebCaptureResult> {
  const safeUrl = (await assertPublicHttpUrl(url)).href
  return new Promise((resolve, reject) => {
    const win = new BrowserWindow({
      show: false,
      width: 1280,
      height: 800,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true
      }
    })

    let settled = false
    const finish = (fn: () => void) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (!win.isDestroyed()) win.destroy()
      fn()
    }

    const timer = setTimeout(() => {
      finish(() => reject(new Error('浏览器抓取超时，该站可能需登录或禁止访问')))
    }, TIMEOUT_MS)

    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

    const blockUnsafeNavigation = (event: Electron.Event, targetUrl: string) => {
      try {
        const parsed = new URL(targetUrl)
        const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '')
        if (
          (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
          host === 'localhost' ||
          host.endsWith('.localhost') ||
          host.endsWith('.local') ||
          host.endsWith('.internal') ||
          (net.isIP(host) && isPrivateAddress(host))
        ) {
          event.preventDefault()
          finish(() => reject(new Error('仅支持访问公网网页地址')))
        }
      } catch {
        event.preventDefault()
      }
    }
    win.webContents.on('will-navigate', blockUnsafeNavigation)
    win.webContents.on('will-redirect', blockUnsafeNavigation)

    win.webContents.on('did-fail-load', (_event, code, description, validatedURL) => {
      if (validatedURL === 'about:blank') return
      finish(() =>
        reject(
          new Error(
            description
              ? `页面加载失败：${description}`
              : `页面加载失败（错误码 ${code}）`
          )
        )
      )
    })

    win.loadURL(safeUrl, { userAgent: USER_AGENT }).catch((err) => finish(() => reject(err)))

    win.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        try {
          const finalUrl = win.webContents.getURL()
          if (!finalUrl || finalUrl === 'about:blank') {
            finish(() => reject(new Error('页面未加载成功')))
            return
          }
          await assertPublicHttpUrl(finalUrl)

          const extracted = (await win.webContents.executeJavaScript(`
            (function () {
              const getMeta = (sel) => document.querySelector(sel)?.getAttribute('content') || '';
              const title = getMeta('meta[property="og:title"]') || document.title || '';
              const description =
                getMeta('meta[property="og:description"]') ||
                getMeta('meta[name="description"]') ||
                '';
              let coverImage =
                getMeta('meta[property="og:image"]') ||
                getMeta('meta[name="twitter:image"]') ||
                '';
              if (!coverImage) {
                const img = document.querySelector('article img, main img, img');
                coverImage = img && img.src ? img.src : '';
              }
              const pick =
                document.querySelector('article') ||
                document.querySelector('main') ||
                document.body;
              const clone = pick ? pick.cloneNode(true) : document.body.cloneNode(true);
              clone.querySelectorAll('script, style, noscript, nav, footer, header, aside').forEach((el) => el.remove());
              const content = (clone.textContent || '').replace(/\\s+/g, ' ').trim();
              return { title, description, coverImage, content };
            })()
          `)) as {
            title?: unknown
            description?: unknown
            coverImage?: unknown
            content?: unknown
          }

          let coverImage = String(extracted.coverImage || '')
          if (coverImage) coverImage = absolutize(finalUrl, coverImage)
          const content = String(extracted.content || '').trim()
          const title = String(extracted.title || '').trim()
          const description = String(extracted.description || '').trim()

          if (!title && !content && !description) {
            finish(() =>
              reject(new Error('未能读取页面内容，该链接可能需要登录，或禁止外部访问'))
            )
            return
          }

          finish(() =>
            resolve({
              url: finalUrl,
              title: title || finalUrl,
              description,
              coverImage,
              content: content.slice(0, 50000),
              images: []
            })
          )
        } catch (err) {
          finish(() => reject(err instanceof Error ? err : new Error(String(err))))
        }
      }, SPA_SETTLE_MS)
    })
  })
}

export const handleWebCapture = async (
  _event: Electron.IpcMainInvokeEvent,
  url: string
): Promise<WebCaptureResult> => {
  const targetUrl = await assertPublicHttpUrl(normalizeInputUrl(url))
  const trimmed = targetUrl.href
  try {
    return await captureWithFetch(trimmed)
  } catch (fetchError) {
    console.warn('Web fetch capture failed, fallback to browser:', fetchError)
    try {
      return await captureWithBrowser(trimmed)
    } catch (browserError) {
      console.error('Web browser capture error:', browserError)
      const browserMsg =
        browserError instanceof Error ? browserError.message : '浏览器抓取失败'
      const fetchMsg =
        fetchError instanceof Error ? mapFetchError(fetchError).message : '网络请求失败'
      throw new Error(`${browserMsg}（直连：${fetchMsg}）`)
    }
  }
}

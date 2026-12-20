import fs from 'fs'
import path from 'path'
import { query } from '../database'
import { resolveStoredFile } from '../fileManager'

interface MaterialRow {
  id: string
  type: string
  title: string | null
  content: string | null
  ocr_text: string | null
  is_deleted: number
}

interface WebCaptureRow {
  url: string | null
  web_title: string | null
  web_description: string | null
}

interface MaterialFileRow {
  file_type: string
  file_name: string
  file_path: string
}

interface ExportOneResult {
  materialId: string
  folderPath: string
  filesWritten: string[]
}

interface ExportResult {
  exported: ExportOneResult[]
  failed: { id: string; error: string }[]
}

function safeFolderName(title: string | null, id: string) {
  const base = (title || '未命名素材')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)
    .replace(/[. ]+$/g, '')
  const shortId = id.replace(/-/g, '').slice(0, 8)
  return `${base || '未命名素材'}_${shortId}`
}

function stripHtml(html: string | null) {
  if (!html) return ''
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<\/div>/gi, '\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function ensureUniquePath(dir: string, filename: string) {
  const ext = path.extname(filename)
  const stem = path.basename(filename, ext)
  let candidate = path.join(dir, filename)
  let i = 1
  while (fs.existsSync(candidate)) {
    candidate = path.join(dir, `${stem}_${i}${ext}`)
    i += 1
  }
  return candidate
}

function copyMaterialFile(file: MaterialFileRow, targetDir: string, written: string[]) {
  const src = resolveStoredFile(file.file_path)
  if (!fs.existsSync(src)) return
  const sub =
    file.file_type === 'image' ? 'images' : file.file_type === 'audio' ? 'audios' : 'attachments'
  const destDir = path.join(targetDir, sub)
  fs.mkdirSync(destDir, { recursive: true })
  const dest = ensureUniquePath(destDir, file.file_name || path.basename(src))
  fs.copyFileSync(src, dest)
  written.push(dest)
}

export const exportOneMaterial = (materialId: string, targetRoot: string): ExportOneResult => {
  if (typeof materialId !== 'string' || !materialId.trim()) {
    throw new Error('无效的素材 ID')
  }
  if (typeof targetRoot !== 'string' || !targetRoot.trim()) {
    throw new Error('导出目录不存在')
  }
  const exportRoot = path.resolve(targetRoot)
  if (!fs.existsSync(exportRoot) || !fs.statSync(exportRoot).isDirectory()) {
    throw new Error('导出目录不存在')
  }
  const materials = query<MaterialRow>('SELECT * FROM materials WHERE id = ?', [materialId])
  if (!materials.length) {
    throw new Error('素材不存在')
  }
  const material = materials[0]
  if (material.is_deleted === 1) {
    throw new Error('回收站内素材不可导出')
  }

  const folderPath = path.join(exportRoot, safeFolderName(material.title, material.id))
  fs.mkdirSync(folderPath, { recursive: true })

  const written: string[] = []
  const plain = stripHtml(material.content)
  if (plain) {
    const txtPath = path.join(folderPath, 'note.txt')
    fs.writeFileSync(txtPath, plain, 'utf8')
    written.push(txtPath)
  }

  if (material.ocr_text?.trim()) {
    const ocrPath = path.join(folderPath, 'ocr.txt')
    fs.writeFileSync(ocrPath, material.ocr_text.trim(), 'utf8')
    written.push(ocrPath)
  }

  const webs = query<WebCaptureRow>('SELECT * FROM web_captures WHERE material_id = ?', [
    materialId
  ])
  if (webs.length) {
    const web = webs[0]
    const md = [
      `# ${web.web_title || material.title || '网页收藏'}`,
      '',
      web.url ? `来源：${web.url}` : '',
      web.web_description ? '' : '',
      web.web_description || '',
      plain ? '' : '',
      plain ? '## 笔记正文' : '',
      plain || ''
    ]
      .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
      .join('\n')
      .trim()
    const mdPath = path.join(folderPath, 'web.md')
    fs.writeFileSync(mdPath, md + '\n', 'utf8')
    written.push(mdPath)
  }

  const files = query<MaterialFileRow>(
    'SELECT file_type, file_name, file_path FROM material_files WHERE material_id = ?',
    [materialId]
  )
  for (const file of files) {
    copyMaterialFile(file, folderPath, written)
  }

  if (!written.length) {
    const placeholder = path.join(folderPath, 'empty.txt')
    fs.writeFileSync(placeholder, '（该素材无可导出内容）\n', 'utf8')
    written.push(placeholder)
  }

  return { materialId, folderPath, filesWritten: written }
}

export const exportMaterials = (materialIds: string[], targetRoot: string): ExportResult => {
  const exported: ExportOneResult[] = []
  const failed: { id: string; error: string }[] = []
  for (const id of materialIds) {
    try {
      exported.push(exportOneMaterial(id, targetRoot))
    } catch (err) {
      failed.push({
        id,
        error: err instanceof Error ? err.message : String(err)
      })
    }
  }
  return { exported, failed }
}

export const handleExportMaterials = async (
  _event: Electron.IpcMainInvokeEvent,
  materialIds: string[],
  targetRoot: string
) => {
  if (
    !Array.isArray(materialIds) ||
    !materialIds.length ||
    materialIds.some((id) => typeof id !== 'string' || !id.trim())
  ) {
    throw new Error('未选择要导出的素材')
  }
  return exportMaterials(materialIds, targetRoot)
}

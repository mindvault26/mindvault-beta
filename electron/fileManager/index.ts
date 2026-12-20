import fs from 'fs'
import path from 'path'
import { app } from 'electron'
import { v4 as uuidv4 } from 'uuid'
import { getStorageRoot } from '../database'

let STORAGE_ROOT = ''
const FILE_SUBDIRS = ['images', 'audios', 'attachments']
const ROOT_SUBDIRS = ['files', 'cache', 'exports']

/** 单文件上传上限（与渲染进程导入提示保持一致：100MB） */
const MAX_UPLOAD_BYTES = 100 * 1024 * 1024
const MAX_IMPORT_FILES = 100

const ALLOWED_FILE_EXTS: Record<SaveFilePayload['type'], Set<string>> = {
  image: new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp']),
  audio: new Set(['.mp3', '.wav']),
  attachment: new Set(['.pdf', '.txt', '.md', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.zip'])
}

const ALLOWED_TYPES = new Set<SaveFilePayload['type']>(['image', 'audio', 'attachment'])

export interface SaveFilePayload {
  name: string
  data: number[] | Buffer | Uint8Array
  type: 'image' | 'audio' | 'attachment'
}

export interface SavedFileResult {
  filename: string
  relativePath: string
  filePath: string
  fileSize: number
  originalName: string
}

const ensureDir = (dir: string) => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true })
  }
}

const getRootPath = () => path.resolve(STORAGE_ROOT || getStorageRoot())

export const initStorage = (storageRoot?: string) => {
  STORAGE_ROOT = storageRoot || getStorageRoot() || app.getPath('userData')
  ensureDir(STORAGE_ROOT)
  ROOT_SUBDIRS.forEach((dir) => {
    ensureDir(path.join(STORAGE_ROOT, dir))
  })
  FILE_SUBDIRS.forEach((dir) => {
    ensureDir(path.join(STORAGE_ROOT, 'files', dir))
  })
}

export const setStoragePath = (newRoot: string) => {
  initStorage(newRoot)
}

export const getFilesDir = () => {
  return path.join(STORAGE_ROOT || getStorageRoot(), 'files')
}

const isInside = (parent: string, target: string) => {
  const rel = path.relative(parent, target)
  return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel)
}

/**
 * 将渲染进程传入的“相对存储路径”解析为绝对路径。
 * 拒绝绝对路径、盘符路径、包含 .. 的越界路径与空字节，防止任意文件读取/删除。
 */
export const resolveStoragePath = (relativePath: string) => {
  if (!relativePath || typeof relativePath !== 'string' || relativePath.includes('\0')) {
    throw new Error('无效的文件路径')
  }
  const root = getRootPath()
  const normalized = relativePath.replace(/\\/g, '/')
  if (
    path.isAbsolute(relativePath) ||
    path.posix.isAbsolute(normalized) ||
    path.win32.isAbsolute(relativePath) ||
    /^[a-zA-Z]:/.test(normalized)
  ) {
    throw new Error('不允许使用绝对路径')
  }
  const absolute = path.resolve(root, normalized)
  if (!isInside(root, absolute)) {
    throw new Error('文件路径越界')
  }
  return absolute
}

/** 仅允许访问存储目录下 files/ 内的素材文件（数据库、指针文件等不可经协议/删除访问） */
export const resolveStoredFile = (relativePath: string) => {
  const absolute = resolveStoragePath(relativePath)
  const filesRoot = path.resolve(getRootPath(), 'files')
  if (!isInside(filesRoot, absolute)) {
    throw new Error('仅允许访问素材文件目录')
  }
  return absolute
}

export const toRelativeStoragePath = (absolutePath: string) => {
  const root = getRootPath()
  const rel = path.relative(root, absolutePath)
  return rel.split(path.sep).join('/')
}

const kindToSubdir = (type: SaveFilePayload['type']) => {
  switch (type) {
    case 'image':
      return 'images'
    case 'audio':
      return 'audios'
    default:
      return 'attachments'
  }
}

const sanitizeExtension = (name: string, type: SaveFilePayload['type']) => {
  const base = path.basename(name || '')
  const ext = path.extname(base).toLowerCase()
  if (ALLOWED_FILE_EXTS[type].has(ext)) return ext
  if (type === 'attachment' && /^\.[a-z0-9]{1,10}$/i.test(ext)) return ext
  throw new Error(
    type === 'image'
      ? '仅支持 png/jpg/jpeg/gif/webp 图片'
      : type === 'audio'
        ? '仅支持 mp3/wav 音频'
        : '不支持的文件类型'
  )
}

const toBuffer = (data: SaveFilePayload['data']): Buffer => {
  if (Buffer.isBuffer(data)) return data
  if (data instanceof Uint8Array) return Buffer.from(data)
  if (Array.isArray(data)) {
    if (data.length > MAX_UPLOAD_BYTES) throw new Error('文件过大（上限 100MB）')
    return Buffer.from(data as number[])
  }
  throw new Error('无效的文件数据')
}

export const saveFileBuffer = (payload: SaveFilePayload): SavedFileResult => {
  if (!payload || typeof payload !== 'object') throw new Error('无效的上传参数')
  if (!ALLOWED_TYPES.has(payload.type)) throw new Error('不支持的文件类型')
  if (typeof payload.name !== 'string' || !payload.name.trim()) throw new Error('缺少文件名')

  if (!STORAGE_ROOT) {
    initStorage()
  }

  const ext = sanitizeExtension(payload.name, payload.type)
  const filename = `${uuidv4()}${ext}`
  const subdir = kindToSubdir(payload.type)
  const targetDir = path.join(getRootPath(), 'files', subdir)
  ensureDir(targetDir)

  const buffer = toBuffer(payload.data)
  if (!buffer.length) throw new Error('文件内容为空')
  if (buffer.length > MAX_UPLOAD_BYTES) throw new Error('文件过大（上限 100MB）')

  const targetPath = path.join(targetDir, filename)
  fs.writeFileSync(targetPath, buffer)

  return {
    filename,
    relativePath: `files/${subdir}/${filename}`,
    filePath: targetPath,
    fileSize: buffer.length,
    originalName: path.basename(payload.name)
  }
}

/** IPC handler: accepts serializable payload, not DOM File */
export const handleFileUpload = async (
  _event: Electron.IpcMainInvokeEvent,
  payload: SaveFilePayload
) => {
  return saveFileBuffer(payload)
}

export const handleFileDelete = async (
  _event: Electron.IpcMainInvokeEvent,
  filePathOrRelative: string
) => {
  const absolute = resolveStoredFile(filePathOrRelative)
  if (!fs.existsSync(absolute)) return
  const stat = fs.lstatSync(absolute)
  if (!stat.isFile()) {
    throw new Error('仅允许删除素材文件')
  }
  fs.unlinkSync(absolute)
}

export const handleFileImportPaths = async (
  _event: Electron.IpcMainInvokeEvent,
  paths: string[],
  type: SaveFilePayload['type']
) => {
  if (!ALLOWED_TYPES.has(type)) throw new Error('不支持的文件类型')
  if (!Array.isArray(paths)) throw new Error('无效的文件列表')
  if (paths.length > MAX_IMPORT_FILES) throw new Error(`一次最多导入 ${MAX_IMPORT_FILES} 个文件`)

  const saved: SavedFileResult[] = []
  try {
    for (const filePath of paths) {
      if (typeof filePath !== 'string' || !filePath.trim()) {
        throw new Error('无效的文件路径')
      }
      const stat = fs.statSync(filePath)
      if (!stat.isFile()) throw new Error('仅支持导入文件')
      if (stat.size <= 0) throw new Error('文件内容为空')
      if (stat.size > MAX_UPLOAD_BYTES) throw new Error('文件过大（上限 100MB）')
      const buffer = fs.readFileSync(filePath)
      saved.push(
        saveFileBuffer({
          name: path.basename(filePath),
          data: buffer,
          type
        })
      )
    }
    return saved
  } catch (error) {
    // 任一文件失败时回滚已复制文件，避免留下孤立素材
    for (const item of saved) {
      try {
        fs.unlinkSync(item.filePath)
      } catch {
        /* ignore rollback failure */
      }
    }
    throw error
  }
}

export const getFileUrl = (filePathOrRelative: string) => {
  const absolute = resolveStoredFile(filePathOrRelative)
  const normalized = absolute.replace(/\\/g, '/')
  return normalized.startsWith('/') ? `file://${normalized}` : `file:///${normalized}`
}

export const clearCache = () => {
  const cacheDir = path.join(getRootPath(), 'cache')
  if (fs.existsSync(cacheDir)) {
    fs.rmSync(cacheDir, { recursive: true, force: true })
  }
  ensureDir(cacheDir)
}

export const getStorageSize = () => {
  let totalSize = 0
  const root = path.join(getRootPath(), 'files')
  const walkDir = (dir: string) => {
    if (!fs.existsSync(dir)) return
    for (const file of fs.readdirSync(dir)) {
      const fullPath = path.join(dir, file)
      const stat = fs.lstatSync(fullPath)
      if (stat.isSymbolicLink()) continue
      if (stat.isDirectory()) {
        walkDir(fullPath)
      } else {
        totalSize += stat.size
      }
    }
  }
  walkDir(root)
  return totalSize
}

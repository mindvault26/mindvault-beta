import fs from 'fs'
import path from 'path'
import { app } from 'electron'
import {
  closeDatabase,
  getDbPath,
  getStorageRoot,
  initDatabase,
  run,
  writeStorageRootPointer
} from '../database'
import { clearCache, getStorageSize, initStorage, setStoragePath } from '../fileManager'

function dirSize(dir: string) {
  if (!fs.existsSync(dir)) return 0
  let total = 0
  const walk = (current: string) => {
    for (const name of fs.readdirSync(current)) {
      const full = path.join(current, name)
      const stat = fs.statSync(full)
      if (stat.isDirectory()) walk(full)
      else total += stat.size
    }
  }
  walk(dir)
  return total
}

function copyPath(src: string, dest: string) {
  if (!fs.existsSync(src)) return
  fs.cpSync(src, dest, { recursive: true, force: true })
}

function reopenRoot(root: string) {
  setStoragePath(root)
  initStorage(root)
  initDatabase(root)
  writeStorageRootPointer(root)
}

const isNestedPath = (parent: string, child: string) => {
  const rel = path.relative(parent, child)
  return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel)
}

export const getStorageInfo = () => {
  const root = getStorageRoot()
  const cacheDir = path.join(root, 'cache')
  const ocrCacheDir = path.join(app.getPath('userData'), 'tesseract')
  return {
    storagePath: root,
    filesSize: getStorageSize(),
    cacheSize: dirSize(cacheDir),
    ocrCacheSize: dirSize(ocrCacheDir),
    dbPath: getDbPath(root)
  }
}

export const handleClearCache = async () => {
  clearCache()
  return getStorageInfo()
}

export const handleClearOcrCache = async () => {
  const ocrCacheDir = path.join(app.getPath('userData'), 'tesseract')
  if (fs.existsSync(ocrCacheDir)) {
    fs.rmSync(ocrCacheDir, { recursive: true, force: true })
  }
  return getStorageInfo()
}

export const handleChangeStoragePath = async (
  _event: Electron.IpcMainInvokeEvent,
  newRoot: string,
  migrate: boolean
): Promise<{ storagePath: string; migrated: boolean; restarted: boolean }> => {
  if (!newRoot || typeof newRoot !== 'string' || !newRoot.trim() || newRoot.includes('\0')) {
    throw new Error('无效的存储路径')
  }
  if (typeof migrate !== 'boolean') {
    throw new Error('无效的迁移参数')
  }

  const oldRoot = getStorageRoot()
  const normalizedNew = path.resolve(newRoot)
  const normalizedOld = path.resolve(oldRoot)
  if (normalizedNew === normalizedOld) {
    return { storagePath: oldRoot, migrated: false, restarted: false }
  }
  if (normalizedNew === path.parse(normalizedNew).root) {
    throw new Error('不能将磁盘根目录设为存储路径')
  }
  if (isNestedPath(normalizedOld, normalizedNew) || isNestedPath(normalizedNew, normalizedOld)) {
    throw new Error('新存储目录不能与当前存储目录互相嵌套')
  }

  fs.mkdirSync(normalizedNew, { recursive: true })
  const newDbPath = getDbPath(normalizedNew)
  const oldDbPath = getDbPath(normalizedOld)

  if (migrate) {
    if (fs.existsSync(newDbPath)) {
      throw new Error('目标目录已有 MindVault 数据库，请选择空目录或取消迁移')
    }
    if (!fs.existsSync(oldDbPath)) {
      throw new Error('当前数据库不存在，无法迁移')
    }

    closeDatabase()
    try {
      fs.copyFileSync(oldDbPath, newDbPath)
      copyPath(path.join(normalizedOld, 'files'), path.join(normalizedNew, 'files'))
      copyPath(path.join(normalizedOld, 'exports'), path.join(normalizedNew, 'exports'))
      fs.mkdirSync(path.join(normalizedNew, 'cache'), { recursive: true })
      reopenRoot(normalizedNew)
      run('UPDATE settings SET storage_path = ?, updated_at = ? WHERE id = 1', [
        normalizedNew,
        new Date().toISOString()
      ])
      return { storagePath: normalizedNew, migrated: true, restarted: false }
    } catch (err) {
      try {
        if (fs.existsSync(newDbPath)) fs.unlinkSync(newDbPath)
      } catch {
        /* ignore */
      }
      try {
        reopenRoot(normalizedOld)
      } catch {
        /* ignore */
      }
      throw err instanceof Error ? err : new Error(String(err))
    }
  }

  closeDatabase()
  try {
    reopenRoot(normalizedNew)
    run('UPDATE settings SET storage_path = ?, updated_at = ? WHERE id = 1', [
      normalizedNew,
      new Date().toISOString()
    ])
    return { storagePath: normalizedNew, migrated: false, restarted: false }
  } catch (err) {
    try {
      reopenRoot(normalizedOld)
    } catch {
      /* ignore */
    }
    throw err instanceof Error ? err : new Error(String(err))
  }
}

export const handleGetStorageInfo = async () => getStorageInfo()


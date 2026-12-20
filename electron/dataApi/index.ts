import { ipcMain } from 'electron'
import fs from 'fs'
import path from 'path'
import { get, query, run } from '../database'
import { resolveStoredFile } from '../fileManager'

/**
 * 专用数据 IPC：所有 SQL 均在此处固化，渲染进程只能调用按业务命名的接口，
 * 不再接收任意 SQL 字符串，避免页面被注入后通过通用 SQL 接口读写数据库。
 */

const MATERIAL_TYPES = new Set(['text', 'image', 'audio', 'web', 'mixed'])
const FILE_TYPES = new Set(['image', 'audio', 'attachment'])

const COVER_PATH_SQL = `(
  SELECT file_path FROM material_files mf
  WHERE mf.material_id = m.id AND mf.file_type = 'image'
  ORDER BY mf.id LIMIT 1
) AS cover_path`

const WEB_TITLE_SQL = `(
  SELECT web_title FROM web_captures wc
  WHERE wc.material_id = m.id
  LIMIT 1
) AS web_title`

const MAX_BATCH_IDS = 1000

const asString = (value: unknown, field: string): string => {
  if (typeof value !== 'string') throw new Error(`无效的${field}`)
  return value
}

const asNonEmptyString = (value: unknown, field: string): string => {
  const text = asString(value, field).trim()
  if (!text) throw new Error(`${field}不能为空`)
  return text
}

const asInteger = (value: unknown, field: string): number => {
  if (typeof value !== 'number' || !Number.isInteger(value)) throw new Error(`无效的${field}`)
  return value
}

const asNullableInteger = (value: unknown, field: string): number | null => {
  if (value === null || value === undefined) return null
  return asInteger(value, field)
}

const asNullableString = (value: unknown, field: string): string | null => {
  if (value === null || value === undefined) return null
  return asString(value, field)
}

const asIdList = (ids: unknown): string[] => {
  if (!Array.isArray(ids)) throw new Error('无效的素材列表')
  if (ids.length > MAX_BATCH_IDS) throw new Error('单次操作数量过多')
  return ids.map((id) => asNonEmptyString(id, '素材 ID'))
}

const toLikeParam = (keyword: string): string => {
  const escaped = keyword.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_')
  return `%${escaped}%`
}

const materialExists = (id: string) => {
  return !!get('SELECT id FROM materials WHERE id = ?', [id])
}

const folderExists = (id: number) => {
  return !!get('SELECT id FROM folders WHERE id = ?', [id])
}

// ---------- 文件夹 ----------

const getMaxFolderSort = (parentId: number | null): number => {
  const row =
    parentId === null
      ? get<{ max_order: number }>(
          'SELECT COALESCE(MAX(sort_order), -1) as max_order FROM folders WHERE parent_id IS NULL'
        )
      : get<{ max_order: number }>(
          'SELECT COALESCE(MAX(sort_order), -1) as max_order FROM folders WHERE parent_id = ?',
          [parentId]
        )
  return row?.max_order ?? -1
}

const listFolders = () => query('SELECT * FROM folders ORDER BY parent_id, sort_order, created_at')

const createFolder = (_event: Electron.IpcMainInvokeEvent, payload: unknown) => {
  const data = (payload ?? {}) as { name?: unknown; parentId?: unknown }
  const name = asNonEmptyString(data.name, '文件夹名称')
  const parentId = asNullableInteger(data.parentId, '父文件夹 ID')
  if (parentId !== null && !folderExists(parentId)) throw new Error('父文件夹不存在')

  const now = new Date().toISOString()
  const result = run(
    'INSERT INTO folders (name, parent_id, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
    [name, parentId, getMaxFolderSort(parentId) + 1, now, now]
  )
  return Number(result.lastInsertRowid)
}

const updateFolder = (_event: Electron.IpcMainInvokeEvent, payload: unknown) => {
  const data = (payload ?? {}) as { id?: unknown; name?: unknown }
  const id = asInteger(data.id, '文件夹 ID')
  const name = asNonEmptyString(data.name, '文件夹名称')
  if (!folderExists(id)) throw new Error('文件夹不存在')
  run('UPDATE folders SET name = ?, updated_at = ? WHERE id = ?', [
    name,
    new Date().toISOString(),
    id
  ])
}

const deleteFolder = (_event: Electron.IpcMainInvokeEvent, id: unknown) => {
  const folderId = asInteger(id, '文件夹 ID')
  run('DELETE FROM folders WHERE id = ?', [folderId])
}

const moveFolder = (_event: Electron.IpcMainInvokeEvent, payload: unknown) => {
  const data = (payload ?? {}) as { folderId?: unknown; newParentId?: unknown }
  const folderId = asInteger(data.folderId, '文件夹 ID')
  const newParentId = asNullableInteger(data.newParentId, '目标文件夹 ID')
  if (!folderExists(folderId)) throw new Error('文件夹不存在')
  if (newParentId !== null && !folderExists(newParentId)) throw new Error('目标文件夹不存在')

  if (newParentId !== null) {
    if (newParentId === folderId) throw new Error('不能将文件夹移动到自身')
    const descendant = get(
      `WITH RECURSIVE descendants(id) AS (
         SELECT id FROM folders WHERE parent_id = ?
         UNION ALL
         SELECT f.id FROM folders f JOIN descendants d ON f.parent_id = d.id
       )
       SELECT id FROM descendants WHERE id = ?`,
      [folderId, newParentId]
    )
    if (descendant) throw new Error('不能将文件夹移动到其子文件夹')
  }

  run('UPDATE folders SET parent_id = ?, sort_order = ?, updated_at = ? WHERE id = ?', [
    newParentId,
    getMaxFolderSort(newParentId) + 1,
    new Date().toISOString(),
    folderId
  ])
}

// ---------- 设置 ----------

const getSettings = () => {
  return get('SELECT * FROM settings WHERE id = 1') ?? null
}

const setTheme = (_event: Electron.IpcMainInvokeEvent, theme: unknown) => {
  if (theme !== 'light' && theme !== 'dark') throw new Error('无效的主题')
  run('UPDATE settings SET theme = ?, updated_at = ? WHERE id = 1', [
    theme,
    new Date().toISOString()
  ])
}

const setStoragePath = (_event: Electron.IpcMainInvokeEvent, newPath: unknown) => {
  const value = asNonEmptyString(newPath, '存储路径')
  run('UPDATE settings SET storage_path = ?, updated_at = ? WHERE id = 1', [
    value,
    new Date().toISOString()
  ])
}

// ---------- 素材 ----------

const listMaterials = (
  _event: Electron.IpcMainInvokeEvent,
  payload: { keyword?: unknown; deleted?: unknown } = {}
) => {
  const keyword = typeof payload?.keyword === 'string' ? payload.keyword.trim() : ''
  if (keyword) {
    const targetDeleted = payload?.deleted === 1 ? 1 : 0
    const pattern = toLikeParam(keyword)
    return query(
      `SELECT DISTINCT m.*, ${COVER_PATH_SQL}, ${WEB_TITLE_SQL}
       FROM materials m
       LEFT JOIN material_tags t ON t.material_id = m.id
       LEFT JOIN web_captures w ON w.material_id = m.id
       WHERE m.is_deleted = ?
         AND (
           IFNULL(m.title, '') LIKE ? ESCAPE '\\'
           OR IFNULL(m.content, '') LIKE ? ESCAPE '\\'
           OR IFNULL(m.ocr_text, '') LIKE ? ESCAPE '\\'
           OR IFNULL(t.tag_name, '') LIKE ? ESCAPE '\\'
           OR IFNULL(w.web_title, '') LIKE ? ESCAPE '\\'
         )
       ORDER BY m.updated_at DESC`,
      [targetDeleted, pattern, pattern, pattern, pattern, pattern]
    )
  }

  return query(
    `SELECT m.*, ${COVER_PATH_SQL}, ${WEB_TITLE_SQL}
     FROM materials m
     ORDER BY m.updated_at DESC`
  )
}

const getMaterialDetail = (_event: Electron.IpcMainInvokeEvent, id: unknown) => {
  const materialId = asNonEmptyString(id, '素材 ID')
  const rows = query('SELECT * FROM materials WHERE id = ?', [materialId])
  if (!rows.length) return null

  const files = query('SELECT * FROM material_files WHERE material_id = ?', [materialId])
  const tags = query('SELECT * FROM material_tags WHERE material_id = ?', [materialId])
  const webCaptures = query('SELECT * FROM web_captures WHERE material_id = ?', [materialId])

  return {
    ...rows[0],
    files,
    tags,
    web_capture: webCaptures.length ? webCaptures[0] : undefined
  }
}

const createMaterial = (_event: Electron.IpcMainInvokeEvent, payload: unknown) => {
  const data = (payload ?? {}) as {
    id?: unknown
    type?: unknown
    title?: unknown
    content?: unknown
    folderId?: unknown
  }
  const id = asNonEmptyString(data.id, '素材 ID')
  const type = asNonEmptyString(data.type, '素材类型')
  if (!MATERIAL_TYPES.has(type)) throw new Error('无效的素材类型')
  const title = asNullableString(data.title, '标题')
  const content = asNullableString(data.content, '正文')
  const folderId = asNullableInteger(data.folderId, '文件夹 ID')
  if (folderId !== null && !folderExists(folderId)) throw new Error('文件夹不存在')

  const now = new Date().toISOString()
  run(
    'INSERT INTO materials (id, type, title, content, folder_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [id, type, title, content, folderId, now, now]
  )
  return id
}

const updateMaterial = (_event: Electron.IpcMainInvokeEvent, payload: unknown) => {
  const data = (payload ?? {}) as { id?: unknown; patch?: unknown }
  const id = asNonEmptyString(data.id, '素材 ID')
  if (!data.patch || typeof data.patch !== 'object') throw new Error('无效的更新内容')
  if (!materialExists(id)) throw new Error('素材不存在')

  const patch = data.patch as Record<string, unknown>
  const fields: string[] = []
  const params: unknown[] = []

  if (Object.prototype.hasOwnProperty.call(patch, 'title')) {
    fields.push('title = ?')
    params.push(asNullableString(patch.title, '标题'))
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'content')) {
    fields.push('content = ?')
    params.push(asNullableString(patch.content, '正文'))
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'ocr_text')) {
    fields.push('ocr_text = ?')
    params.push(asNullableString(patch.ocr_text, 'OCR 文本'))
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'folder_id')) {
    const folderId = asNullableInteger(patch.folder_id, '文件夹 ID')
    if (folderId !== null && !folderExists(folderId)) throw new Error('文件夹不存在')
    fields.push('folder_id = ?')
    params.push(folderId)
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'is_favorite')) {
    const favorite = asInteger(patch.is_favorite, '收藏状态')
    if (favorite !== 0 && favorite !== 1) throw new Error('无效的收藏状态')
    fields.push('is_favorite = ?')
    params.push(favorite)
  }

  fields.push('updated_at = ?')
  params.push(new Date().toISOString())
  params.push(id)
  run(`UPDATE materials SET ${fields.join(', ')} WHERE id = ?`, params)
}

const setMaterialType = (_event: Electron.IpcMainInvokeEvent, payload: unknown) => {
  const data = (payload ?? {}) as { id?: unknown; type?: unknown }
  const id = asNonEmptyString(data.id, '素材 ID')
  const type = asNonEmptyString(data.type, '素材类型')
  if (!MATERIAL_TYPES.has(type)) throw new Error('无效的素材类型')
  if (!materialExists(id)) throw new Error('素材不存在')
  run('UPDATE materials SET type = ?, updated_at = ? WHERE id = ?', [
    type,
    new Date().toISOString(),
    id
  ])
}

const softDeleteMaterials = (_event: Electron.IpcMainInvokeEvent, ids: unknown) => {
  const list = asIdList(ids)
  const now = new Date().toISOString()
  for (const id of list) {
    run('UPDATE materials SET is_deleted = 1, deleted_at = ? WHERE id = ? AND is_deleted = 0', [
      now,
      id
    ])
  }
}

const restoreMaterials = (_event: Electron.IpcMainInvokeEvent, ids: unknown) => {
  const list = asIdList(ids)
  for (const id of list) {
    const rows = query<{ folder_id: number | null }>(
      'SELECT folder_id FROM materials WHERE id = ? AND is_deleted = 1',
      [id]
    )
    if (!rows.length) continue
    let folderId = rows[0].folder_id
    if (folderId !== null && !folderExists(folderId)) {
      folderId = null
    }
    run('UPDATE materials SET is_deleted = 0, deleted_at = NULL, folder_id = ? WHERE id = ?', [
      folderId,
      id
    ])
  }
}

const deleteMaterialsPermanently = (ids: string[]) => {
  let deleted = 0
  for (const id of ids) {
    const files = query<{ file_path: string }>(
      'SELECT file_path FROM material_files WHERE material_id = ?',
      [id]
    )
    for (const file of files) {
      try {
        const absolute = resolveStoredFile(file.file_path)
        if (fs.existsSync(absolute)) fs.unlinkSync(absolute)
      } catch {
        /* ignore missing or invalid stored path */
      }
    }
    deleted += run('DELETE FROM materials WHERE id = ?', [id]).changes
  }
  return deleted
}

const hardDeleteMaterials = (_event: Electron.IpcMainInvokeEvent, ids: unknown) => {
  deleteMaterialsPermanently(asIdList(ids))
}

const emptyTrash = () => {
  const ids = query<{ id: string }>('SELECT id FROM materials WHERE is_deleted = 1').map(
    (row) => row.id
  )
  deleteMaterialsPermanently(ids)
}

// ---------- 网页抓取记录 ----------

const addWebCapture = (_event: Electron.IpcMainInvokeEvent, payload: unknown) => {
  const data = (payload ?? {}) as {
    materialId?: unknown
    url?: unknown
    title?: unknown
    description?: unknown
    coverImage?: unknown
    body?: unknown
  }
  const materialId = asNonEmptyString(data.materialId, '素材 ID')
  if (!materialExists(materialId)) throw new Error('素材不存在')
  const url = asNonEmptyString(data.url, '网页地址')

  run(
    'INSERT INTO web_captures (material_id, url, web_title, web_description, cover_image_url, web_body, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [
      materialId,
      url,
      asNullableString(data.title, '网页标题'),
      asNullableString(data.description, '网页描述'),
      asNullableString(data.coverImage, '封面地址'),
      asNullableString(data.body, '网页正文'),
      new Date().toISOString()
    ]
  )
}

const removeWebCapture = (_event: Electron.IpcMainInvokeEvent, materialId: unknown) => {
  const id = asNonEmptyString(materialId, '素材 ID')
  run('DELETE FROM web_captures WHERE material_id = ?', [id])
}

// ---------- 标签 ----------

const addTag = (_event: Electron.IpcMainInvokeEvent, payload: unknown) => {
  const data = (payload ?? {}) as { materialId?: unknown; tagName?: unknown }
  const materialId = asNonEmptyString(data.materialId, '素材 ID')
  const tagName = asNonEmptyString(data.tagName, '标签名')
  if (!materialExists(materialId)) throw new Error('素材不存在')
  run(
    `INSERT INTO material_tags (material_id, tag_name, is_auto, created_at) VALUES (?, ?, 0, ?)
     ON CONFLICT(material_id, tag_name) DO UPDATE SET is_auto = 0`,
    [materialId, tagName, new Date().toISOString()]
  )
}

const removeTag = (_event: Electron.IpcMainInvokeEvent, payload: unknown) => {
  const data = (payload ?? {}) as { materialId?: unknown; tagName?: unknown }
  const materialId = asNonEmptyString(data.materialId, '素材 ID')
  const tagName = asNonEmptyString(data.tagName, '标签名')
  run('DELETE FROM material_tags WHERE material_id = ? AND tag_name = ?', [materialId, tagName])
}

const replaceAutoTags = (_event: Electron.IpcMainInvokeEvent, payload: unknown) => {
  const data = (payload ?? {}) as { materialId?: unknown; tags?: unknown }
  const materialId = asNonEmptyString(data.materialId, '素材 ID')
  if (!materialExists(materialId)) throw new Error('素材不存在')
  if (!Array.isArray(data.tags)) throw new Error('无效的标签列表')

  const tags = Array.from(
    new Set(
      data.tags
        .filter((tag): tag is string => typeof tag === 'string')
        .map((tag) => tag.trim())
        .filter(Boolean)
    )
  ).slice(0, 50)

  run('DELETE FROM material_tags WHERE material_id = ? AND is_auto = 1', [materialId])
  const now = new Date().toISOString()
  for (const tag of tags) {
    run(
      'INSERT OR IGNORE INTO material_tags (material_id, tag_name, is_auto, created_at) VALUES (?, ?, 1, ?)',
      [materialId, tag, now]
    )
  }
}

// ---------- 素材文件记录 ----------

const FILE_SUBDIR: Record<string, string> = {
  image: 'images',
  audio: 'audios',
  attachment: 'attachments'
}

const addMaterialFile = (_event: Electron.IpcMainInvokeEvent, payload: unknown) => {
  const data = (payload ?? {}) as {
    materialId?: unknown
    fileType?: unknown
    fileName?: unknown
    filePath?: unknown
    fileSize?: unknown
  }
  const materialId = asNonEmptyString(data.materialId, '素材 ID')
  if (!materialExists(materialId)) throw new Error('素材不存在')
  const fileType = asNonEmptyString(data.fileType, '文件类型')
  if (!FILE_TYPES.has(fileType)) throw new Error('不支持的文件类型')
  const fileName = asNonEmptyString(data.fileName, '文件名')
  const filePath = asNonEmptyString(data.filePath, '文件路径').replace(/\\/g, '/')

  const expectedPrefix = `files/${FILE_SUBDIR[fileType]}/`
  if (!filePath.startsWith(expectedPrefix) || filePath.includes('..')) {
    throw new Error('文件路径与类型不匹配')
  }
  const absolute = resolveStoredFile(filePath)
  if (!fs.existsSync(absolute) || !fs.lstatSync(absolute).isFile()) {
    throw new Error('素材文件不存在')
  }

  let fileSize: number | null = null
  if (data.fileSize !== null && data.fileSize !== undefined) {
    fileSize = asInteger(data.fileSize, '文件大小')
    if (fileSize < 0) throw new Error('无效的文件大小')
  }

  run(
    'INSERT INTO material_files (material_id, file_type, file_name, file_path, file_size, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [materialId, fileType, path.basename(fileName), filePath, fileSize, new Date().toISOString()]
  )
}

const getMaterialFilePath = (_event: Electron.IpcMainInvokeEvent, payload: unknown) => {
  const data = (payload ?? {}) as { id?: unknown; materialId?: unknown }
  const id = asInteger(data.id, '文件 ID')
  const materialId = asNonEmptyString(data.materialId, '素材 ID')
  const row = get<{ file_path: string }>(
    'SELECT file_path FROM material_files WHERE id = ? AND material_id = ?',
    [id, materialId]
  )
  return row?.file_path ?? null
}

const deleteMaterialFile = (_event: Electron.IpcMainInvokeEvent, payload: unknown) => {
  const data = (payload ?? {}) as { id?: unknown; materialId?: unknown }
  const id = asInteger(data.id, '文件 ID')
  const materialId = asNonEmptyString(data.materialId, '素材 ID')
  run('DELETE FROM material_files WHERE id = ? AND material_id = ?', [id, materialId])
}

export const registerDataApi = () => {
  ipcMain.handle('folders:list', listFolders)
  ipcMain.handle('folders:create', createFolder)
  ipcMain.handle('folders:update', updateFolder)
  ipcMain.handle('folders:delete', deleteFolder)
  ipcMain.handle('folders:move', moveFolder)

  ipcMain.handle('settings:get', getSettings)
  ipcMain.handle('settings:setTheme', setTheme)
  ipcMain.handle('settings:setStoragePath', setStoragePath)

  ipcMain.handle('materials:list', listMaterials)
  ipcMain.handle('materials:getDetail', getMaterialDetail)
  ipcMain.handle('materials:create', createMaterial)
  ipcMain.handle('materials:update', updateMaterial)
  ipcMain.handle('materials:setType', setMaterialType)
  ipcMain.handle('materials:softDelete', softDeleteMaterials)
  ipcMain.handle('materials:restore', restoreMaterials)
  ipcMain.handle('materials:hardDelete', hardDeleteMaterials)
  ipcMain.handle('materials:emptyTrash', emptyTrash)

  ipcMain.handle('webCaptures:add', addWebCapture)
  ipcMain.handle('webCaptures:remove', removeWebCapture)

  ipcMain.handle('tags:add', addTag)
  ipcMain.handle('tags:remove', removeTag)
  ipcMain.handle('tags:replaceAuto', replaceAutoTags)

  ipcMain.handle('materialFiles:add', addMaterialFile)
  ipcMain.handle('materialFiles:getPath', getMaterialFilePath)
  ipcMain.handle('materialFiles:delete', deleteMaterialFile)
}

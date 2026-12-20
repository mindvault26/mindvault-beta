import Database from 'better-sqlite3'
import { app } from 'electron'
import fs from 'fs'
import path from 'path'

let db: Database.Database | null = null
let currentStorageRoot = ''

export const getDefaultStorageRoot = () => {
  return app.getPath('userData')
}

export const getStorageRoot = () => {
  return currentStorageRoot || getDefaultStorageRoot()
}

export const getDbPath = (storageRoot?: string) => {
  return path.join(storageRoot || getStorageRoot(), 'mindvault.db')
}

const ensureDir = (dir: string) => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true })
  }
}

const migrateSchema = (database: Database.Database) => {
  const folderCols = database.prepare('PRAGMA table_info(folders)').all() as { name: string }[]
  if (!folderCols.some((c) => c.name === 'sort_order')) {
    database.exec('ALTER TABLE folders ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0')
  }

  const webCols = database.prepare('PRAGMA table_info(web_captures)').all() as { name: string }[]
  if (!webCols.some((c) => c.name === 'web_body')) {
    database.exec('ALTER TABLE web_captures ADD COLUMN web_body TEXT')
  }
}

export const initDatabase = (storageRoot?: string) => {
  const root = storageRoot || getDefaultStorageRoot()
  currentStorageRoot = root
  ensureDir(root)

  const dbPath = getDbPath(root)
  if (db) {
    db.close()
    db = null
  }

  db = new Database(dbPath)
  db.pragma('foreign_keys = ON')
  db.exec(`
    CREATE TABLE IF NOT EXISTS folders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      parent_id INTEGER,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (parent_id) REFERENCES folders(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS materials (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      title TEXT,
      content TEXT,
      ocr_text TEXT,
      folder_id INTEGER,
      is_favorite INTEGER DEFAULT 0,
      is_deleted INTEGER DEFAULT 0,
      deleted_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (folder_id) REFERENCES folders(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS material_files (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      material_id TEXT NOT NULL,
      file_type TEXT NOT NULL,
      file_name TEXT NOT NULL,
      file_path TEXT NOT NULL,
      file_size INTEGER,
      created_at TEXT NOT NULL,
      FOREIGN KEY (material_id) REFERENCES materials(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS material_tags (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      material_id TEXT NOT NULL,
      tag_name TEXT NOT NULL,
      is_auto INTEGER DEFAULT 1,
      created_at TEXT NOT NULL,
      FOREIGN KEY (material_id) REFERENCES materials(id) ON DELETE CASCADE,
      UNIQUE(material_id, tag_name)
    );

    CREATE TABLE IF NOT EXISTS web_captures (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      material_id TEXT NOT NULL,
      url TEXT NOT NULL,
      web_title TEXT,
      web_description TEXT,
      cover_image_url TEXT,
      web_body TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (material_id) REFERENCES materials(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS settings (
      id INTEGER PRIMARY KEY DEFAULT 1,
      storage_path TEXT NOT NULL,
      theme TEXT DEFAULT 'light',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_materials_folder_id ON materials(folder_id);
    CREATE INDEX IF NOT EXISTS idx_materials_is_deleted ON materials(is_deleted);
    CREATE INDEX IF NOT EXISTS idx_materials_is_favorite ON materials(is_favorite);
    CREATE INDEX IF NOT EXISTS idx_material_files_material_id ON material_files(material_id);
    CREATE INDEX IF NOT EXISTS idx_material_tags_material_id ON material_tags(material_id);
    CREATE INDEX IF NOT EXISTS idx_material_tags_tag_name ON material_tags(tag_name);
    CREATE INDEX IF NOT EXISTS idx_web_captures_material_id ON web_captures(material_id);
    CREATE INDEX IF NOT EXISTS idx_folders_parent_id ON folders(parent_id);
  `)
  migrateSchema(db)

  const settingsCount = db.prepare('SELECT COUNT(*) as count FROM settings').get() as { count: number }
  if (settingsCount.count === 0) {
    const now = new Date().toISOString()
    db.prepare(
      'INSERT INTO settings (storage_path, theme, created_at, updated_at) VALUES (?, ?, ?, ?)'
    ).run(root, 'light', now, now)
  }

  const defaultFolderCount = db
    .prepare('SELECT COUNT(*) as count FROM folders WHERE name = ? AND parent_id IS NULL')
    .get('默认分类') as { count: number }
  if (defaultFolderCount.count === 0) {
    const now = new Date().toISOString()
    db.prepare(
      'INSERT INTO folders (name, parent_id, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
    ).run('默认分类', null, 0, now, now)
  }
}

const getPointerPath = () => {
  return path.join(getDefaultStorageRoot(), 'storage-root.json')
}

export const writeStorageRootPointer = (root: string) => {
  ensureDir(getDefaultStorageRoot())
  fs.writeFileSync(getPointerPath(), JSON.stringify({ storagePath: root }, null, 2), 'utf-8')
}

const readStorageRootPointer = (): string | null => {
  const pointerPath = getPointerPath()
  if (!fs.existsSync(pointerPath)) return null
  try {
    const data = JSON.parse(fs.readFileSync(pointerPath, 'utf-8')) as { storagePath?: string }
    return data.storagePath || null
  } catch {
    return null
  }
}

/**
 * Resolve data root:
 * 1) userData/storage-root.json pointer if that root has mindvault.db
 * 2) else legacy settings.storage_path when its db exists
 * 3) else userData
 */
export const initDatabaseFromSettings = () => {
  const bootstrapRoot = getDefaultStorageRoot()
  const pointer = readStorageRootPointer()
  if (pointer && fs.existsSync(getDbPath(pointer))) {
    initDatabase(pointer)
    writeStorageRootPointer(pointer)
    return getStorageRoot()
  }

  const bootstrapDb = getDbPath(bootstrapRoot)
  if (fs.existsSync(bootstrapDb)) {
    let temp: Database.Database | null = null
    try {
      temp = new Database(bootstrapDb, { readonly: true })
      const row = temp.prepare('SELECT storage_path FROM settings WHERE id = 1').get() as
        | { storage_path?: string }
        | undefined
      temp.close()
      temp = null
      if (row?.storage_path && fs.existsSync(getDbPath(row.storage_path))) {
        initDatabase(row.storage_path)
        writeStorageRootPointer(row.storage_path)
        return getStorageRoot()
      }
    } catch {
      if (temp) {
        try {
          temp.close()
        } catch {
          /* ignore */
        }
      }
    }
  }

  initDatabase(bootstrapRoot)
  writeStorageRootPointer(bootstrapRoot)
  return getStorageRoot()
}

export const query = <T = Record<string, unknown>>(sql: string, params: unknown[] = []): T[] => {
  if (!db) throw new Error('Database not initialized')
  return db.prepare(sql).all(...params) as T[]
}

export const run = (sql: string, params: unknown[] = []): Database.RunResult => {
  if (!db) throw new Error('Database not initialized')
  return db.prepare(sql).run(...params)
}

export const get = <T = Record<string, unknown>>(
  sql: string,
  params: unknown[] = []
): T | undefined => {
  if (!db) throw new Error('Database not initialized')
  return db.prepare(sql).get(...params) as T | undefined
}

export const closeDatabase = () => {
  if (db) {
    db.close()
    db = null
  }
}

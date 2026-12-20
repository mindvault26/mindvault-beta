export type MaterialType = 'text' | 'image' | 'audio' | 'web' | 'mixed'

export interface Folder {
  id: number
  name: string
  parent_id: number | null
  sort_order: number
  created_at: string
  updated_at: string
  children?: Folder[]
}

/** Serializable payload for IPC file upload (DOM File cannot cross IPC) */
export interface SaveFilePayload {
  name: string
  data: number[]
  type: 'image' | 'audio' | 'attachment'
}

export interface Material {
  id: string
  type: MaterialType
  title: string | null
  content: string | null
  ocr_text: string | null
  folder_id: number | null
  is_favorite: number
  is_deleted: number
  deleted_at: string | null
  created_at: string
  updated_at: string
  cover_path?: string | null
  web_title?: string | null
}

export interface MaterialFile {
  id: number
  material_id: string
  file_type: 'image' | 'audio' | 'attachment'
  file_name: string
  file_path: string
  file_size: number | null
  created_at: string
}

export interface MaterialTag {
  id: number
  material_id: string
  tag_name: string
  is_auto: number
  created_at: string
}

export interface WebCapture {
  id: number
  material_id: string
  url: string
  web_title: string | null
  web_description: string | null
  cover_image_url: string | null
  web_body: string | null
  created_at: string
}

export interface Settings {
  id: number
  storage_path: string
  theme: 'light' | 'dark'
  created_at: string
  updated_at: string
}

export interface MaterialDetail extends Material {
  files: MaterialFile[]
  tags: MaterialTag[]
  web_capture?: WebCapture
}

export interface WebCaptureResult {
  url: string
  title: string
  description: string
  coverImage: string
  content: string
  images: string[]
}

/** Result of saving an uploaded file into local storage */
export interface SavedFileInfo {
  filename: string
  relativePath: string
  filePath: string
  fileSize: number
  originalName: string
}

export interface StorageInfo {
  storagePath: string
  filesSize: number
  cacheSize: number
  ocrCacheSize: number
  dbPath: string
}

export interface DialogResult {
  canceled: boolean
  filePaths: string[]
}

export interface ExportResult {
  exported: { materialId: string; folderPath: string; filesWritten: string[] }[]
  failed: { id: string; error: string }[]
}

export type AppAction = 'new-note'

import type {
  DialogResult,
  ExportResult,
  Folder,
  Material,
  MaterialDetail,
  MaterialType,
  SavedFileInfo,
  SaveFilePayload,
  Settings,
  StorageInfo,
  WebCaptureResult
} from './index'

export interface ElectronAPI {
  listFolders: () => Promise<Folder[]>
  createFolder: (payload: { name: string; parentId: number | null }) => Promise<number>
  updateFolder: (payload: { id: number; name: string }) => Promise<void>
  deleteFolder: (id: number) => Promise<void>
  moveFolder: (payload: { folderId: number; newParentId: number | null }) => Promise<void>
  getSettings: () => Promise<Settings | null>
  setTheme: (theme: 'light' | 'dark') => Promise<void>
  setStoragePath: (newPath: string) => Promise<void>
  listMaterials: (payload?: { keyword?: string; deleted?: number }) => Promise<Material[]>
  getMaterialDetail: (id: string) => Promise<MaterialDetail | null>
  createMaterial: (payload: {
    id: string
    type: MaterialType
    title: string | null
    content: string | null
    folderId: number | null
  }) => Promise<string>
  updateMaterial: (payload: {
    id: string
    patch: {
      title?: string | null
      content?: string | null
      ocr_text?: string | null
      folder_id?: number | null
      is_favorite?: number
    }
  }) => Promise<void>
  setMaterialType: (payload: { id: string; type: MaterialType }) => Promise<void>
  softDeleteMaterials: (ids: string[]) => Promise<void>
  restoreMaterials: (ids: string[]) => Promise<void>
  hardDeleteMaterials: (ids: string[]) => Promise<void>
  emptyTrash: () => Promise<void>
  addWebCapture: (payload: {
    materialId: string
    url: string
    title: string | null
    description: string | null
    coverImage: string | null
    body: string | null
  }) => Promise<void>
  removeWebCapture: (materialId: string) => Promise<void>
  addTag: (payload: { materialId: string; tagName: string }) => Promise<void>
  removeTag: (payload: { materialId: string; tagName: string }) => Promise<void>
  replaceAutoTags: (payload: { materialId: string; tags: string[] }) => Promise<void>
  addMaterialFile: (payload: {
    materialId: string
    fileType: 'image' | 'audio' | 'attachment'
    fileName: string
    filePath: string
    fileSize: number | null
  }) => Promise<void>
  getMaterialFilePath: (payload: { id: number; materialId: string }) => Promise<string | null>
  deleteMaterialFile: (payload: { id: number; materialId: string }) => Promise<void>
  fileUpload: (payload: SaveFilePayload) => Promise<SavedFileInfo>
  fileDelete: (filePath: string) => Promise<void>
  fileImportPaths: (paths: string[], type: 'image' | 'audio' | 'attachment') => Promise<SavedFileInfo[]>
  getLocalFileUrl: (relativePath: string) => Promise<string>
  ocrRecognize: (imagePath: string) => Promise<string>
  webCapture: (url: string) => Promise<WebCaptureResult>
  openExternal: (url: string) => Promise<void>
  openFileDialog: (options: Record<string, unknown>) => Promise<DialogResult>
  saveFileDialog: (options: Record<string, unknown>) => Promise<{ canceled: boolean; filePath?: string }>
  exportMaterials: (materialIds: string[], targetRoot: string) => Promise<ExportResult>
  getStorageInfo: () => Promise<StorageInfo>
  clearCache: () => Promise<StorageInfo>
  clearOcrCache: () => Promise<StorageInfo>
  changeStoragePath: (
    newPath: string,
    migrate: boolean
  ) => Promise<{ storagePath: string; migrated: boolean; restarted: boolean }>
  windowMinimize: () => Promise<void>
  windowMaximize: () => Promise<void>
  windowClose: () => Promise<void>
  onAppAction?: (listener: (action: 'new-note') => void) => () => void
}

declare global {
  interface Window {
    electronAPI: ElectronAPI
  }
}

export {}

import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('electronAPI', {
  listFolders: () => ipcRenderer.invoke('folders:list'),
  createFolder: (payload: { name: string; parentId: number | null }) =>
    ipcRenderer.invoke('folders:create', payload),
  updateFolder: (payload: { id: number; name: string }) =>
    ipcRenderer.invoke('folders:update', payload),
  deleteFolder: (id: number) => ipcRenderer.invoke('folders:delete', id),
  moveFolder: (payload: { folderId: number; newParentId: number | null }) =>
    ipcRenderer.invoke('folders:move', payload),

  getSettings: () => ipcRenderer.invoke('settings:get'),
  setTheme: (theme: 'light' | 'dark') => ipcRenderer.invoke('settings:setTheme', theme),
  setStoragePath: (newPath: string) => ipcRenderer.invoke('settings:setStoragePath', newPath),

  listMaterials: (payload?: { keyword?: string; deleted?: number }) =>
    ipcRenderer.invoke('materials:list', payload ?? {}),
  getMaterialDetail: (id: string) => ipcRenderer.invoke('materials:getDetail', id),
  createMaterial: (payload: {
    id: string
    type: string
    title: string | null
    content: string | null
    folderId: number | null
  }) => ipcRenderer.invoke('materials:create', payload),
  updateMaterial: (payload: { id: string; patch: Record<string, unknown> }) =>
    ipcRenderer.invoke('materials:update', payload),
  setMaterialType: (payload: { id: string; type: string }) =>
    ipcRenderer.invoke('materials:setType', payload),
  softDeleteMaterials: (ids: string[]) => ipcRenderer.invoke('materials:softDelete', ids),
  restoreMaterials: (ids: string[]) => ipcRenderer.invoke('materials:restore', ids),
  hardDeleteMaterials: (ids: string[]) => ipcRenderer.invoke('materials:hardDelete', ids),
  emptyTrash: () => ipcRenderer.invoke('materials:emptyTrash'),

  addWebCapture: (payload: {
    materialId: string
    url: string
    title: string | null
    description: string | null
    coverImage: string | null
    body: string | null
  }) => ipcRenderer.invoke('webCaptures:add', payload),
  removeWebCapture: (materialId: string) => ipcRenderer.invoke('webCaptures:remove', materialId),

  addTag: (payload: { materialId: string; tagName: string }) =>
    ipcRenderer.invoke('tags:add', payload),
  removeTag: (payload: { materialId: string; tagName: string }) =>
    ipcRenderer.invoke('tags:remove', payload),
  replaceAutoTags: (payload: { materialId: string; tags: string[] }) =>
    ipcRenderer.invoke('tags:replaceAuto', payload),

  addMaterialFile: (payload: {
    materialId: string
    fileType: 'image' | 'audio' | 'attachment'
    fileName: string
    filePath: string
    fileSize: number | null
  }) => ipcRenderer.invoke('materialFiles:add', payload),
  getMaterialFilePath: (payload: { id: number; materialId: string }) =>
    ipcRenderer.invoke('materialFiles:getPath', payload),
  deleteMaterialFile: (payload: { id: number; materialId: string }) =>
    ipcRenderer.invoke('materialFiles:delete', payload),

  fileUpload: (payload: unknown) => ipcRenderer.invoke('file:upload', payload),
  fileDelete: (filePath: string) => ipcRenderer.invoke('file:delete', filePath),
  fileImportPaths: (paths: string[], type: string) =>
    ipcRenderer.invoke('file:importPaths', paths, type),
  getLocalFileUrl: (relativePath: string) =>
    ipcRenderer.invoke('file:getLocalUrl', relativePath),
  ocrRecognize: (imagePath: string) => ipcRenderer.invoke('ocr:recognize', imagePath),
  webCapture: (url: string) => ipcRenderer.invoke('web:capture', url),
  openExternal: (url: string) => ipcRenderer.invoke('shell:openExternal', url),
  openFileDialog: (options: unknown) => ipcRenderer.invoke('dialog:openFile', options),
  saveFileDialog: (options: unknown) => ipcRenderer.invoke('dialog:saveFile', options),
  exportMaterials: (materialIds: string[], targetRoot: string) =>
    ipcRenderer.invoke('export:materials', materialIds, targetRoot),
  getStorageInfo: () => ipcRenderer.invoke('settings:getStorageInfo'),
  clearCache: () => ipcRenderer.invoke('settings:clearCache'),
  clearOcrCache: () => ipcRenderer.invoke('settings:clearOcrCache'),
  changeStoragePath: (newPath: string, migrate: boolean) =>
    ipcRenderer.invoke('settings:changeStoragePath', newPath, migrate),
  windowMinimize: () => ipcRenderer.invoke('window:minimize'),
  windowMaximize: () => ipcRenderer.invoke('window:maximize'),
  windowClose: () => ipcRenderer.invoke('window:close')
})

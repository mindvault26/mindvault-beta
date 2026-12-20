import { defineStore } from 'pinia'
import { ref, computed, watch } from 'vue'
import { v4 as uuidv4 } from 'uuid'
import type {
  ExportResult,
  Material,
  MaterialDetail,
  MaterialType,
  SavedFileInfo
} from '../types'
import { removeOcrSegment, upsertOcrSegment } from '../utils/ocrText'
import { suggestAutoTags } from '../utils/tagGenerator'
import { formatPlainTextToHtml } from '../utils/webContent'

export type ActiveNav = 'all' | 'favorite' | 'trash' | 'folder'

export interface CreateMaterialOptions {
  title?: string | null
  content?: string | null
  folder_id?: number | null
  files?: File[]
  url?: string
}

export interface UpdateMaterialPatch {
  title?: string | null
  content?: string | null
  ocr_text?: string | null
  folder_id?: number | null
  is_favorite?: number
}

export const useMaterialStore = defineStore('material', () => {
  const materials = ref<Material[]>([])
  const selectedMaterialId = ref<string | null>(null)
  const searchQuery = ref('')
  const currentFolderId = ref<number | null>(null)
  const activeNav = ref<ActiveNav>('all')
  const viewMode = ref<'grid' | 'list'>('grid')

  let searchTimer: ReturnType<typeof setTimeout> | null = null

  const isSearching = computed(() => searchQuery.value.trim().length > 0)

  const filteredMaterials = computed(() => {
    if (isSearching.value) {
      return [...materials.value].sort(
        (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
      )
    }
    return materials.value
      .filter((m) => {
        if (activeNav.value === 'trash') return m.is_deleted === 1
        if (m.is_deleted !== 0) return false
        if (activeNav.value === 'favorite') return m.is_favorite === 1
        if (activeNav.value === 'folder' && currentFolderId.value !== null) {
          return m.folder_id === currentFolderId.value
        }
        return true
      })
      .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
  })

  const listTitle = computed(() => {
    if (isSearching.value) return '搜索结果'
    switch (activeNav.value) {
      case 'favorite':
        return '收藏'
      case 'trash':
        return '回收站'
      case 'folder':
        return '素材列表'
      default:
        return '全部素材'
    }
  })

  const selectedMaterial = computed(
    () => materials.value.find((m) => m.id === selectedMaterialId.value) || null
  )

  const favoriteMaterials = computed(() =>
    materials.value.filter((m) => m.is_favorite === 1 && m.is_deleted === 0)
  )

  const deletedMaterials = computed(() => materials.value.filter((m) => m.is_deleted === 1))

  async function loadMaterials() {
    const keyword = searchQuery.value.trim()
    const targetDeleted = activeNav.value === 'trash' ? 1 : 0

    if (keyword) {
      materials.value = await window.electronAPI.listMaterials({
        keyword,
        deleted: targetDeleted
      })
      return
    }

    materials.value = await window.electronAPI.listMaterials()
  }

  function scheduleSearch() {
    if (searchTimer) clearTimeout(searchTimer)
    searchTimer = setTimeout(() => {
      void loadMaterials()
    }, 280)
  }

  watch(searchQuery, () => {
    scheduleSearch()
  })

  watch(activeNav, (next, prev) => {
    if (searchQuery.value.trim() && next !== prev) {
      void loadMaterials()
    }
  })

  async function getMaterialDetail(id: string): Promise<MaterialDetail | null> {
    return (await window.electronAPI.getMaterialDetail(id)) as MaterialDetail | null
  }

  async function createMaterial(type: MaterialType, options: CreateMaterialOptions) {
    const id = uuidv4()
    const folderId =
      options.folder_id !== undefined
        ? options.folder_id
        : activeNav.value === 'folder'
          ? currentFolderId.value
          : null

    await window.electronAPI.createMaterial({
      id,
      type,
      title: options.title || null,
      content: options.content || null,
      folderId
    })

    if (options.files && options.files.length > 0) {
      for (const file of options.files) {
        const fileType = file.type.startsWith('image')
          ? 'image'
          : file.type.startsWith('audio')
            ? 'audio'
            : 'attachment'
        const bytes = new Uint8Array(await file.arrayBuffer())
        const saved = await window.electronAPI.fileUpload({
          name: file.name,
          data: Array.from(bytes),
          type: fileType
        })
        await window.electronAPI.addMaterialFile({
          materialId: id,
          fileType,
          fileName: saved.originalName,
          filePath: saved.relativePath,
          fileSize: saved.fileSize
        })
      }
    }

    if (options.url) {
      const capture = await window.electronAPI.webCapture(options.url)
      await window.electronAPI.addWebCapture({
        materialId: id,
        url: options.url,
        title: capture.title,
        description: capture.description,
        coverImage: capture.coverImage,
        body: null
      })
    }

    await regenerateAutoTags(id)
    await recomputeType(id)
    await loadMaterials()
    return id
  }

  async function updateMaterial(id: string, updates: UpdateMaterialPatch) {
    const patch: UpdateMaterialPatch = {}
    if (updates.title !== undefined) patch.title = updates.title
    if (updates.content !== undefined) patch.content = updates.content
    if (updates.ocr_text !== undefined) patch.ocr_text = updates.ocr_text
    if (updates.folder_id !== undefined) patch.folder_id = updates.folder_id
    if (updates.is_favorite !== undefined) patch.is_favorite = updates.is_favorite

    await window.electronAPI.updateMaterial({ id, patch })

    if (updates.content !== undefined) {
      await regenerateAutoTags(id)
    }

    await loadMaterials()
  }

  async function saveOcrForImage(id: string, imagePath: string, text: string) {
    const detail = await getMaterialDetail(id)
    if (!detail) return
    const nextOcr = upsertOcrSegment(detail.ocr_text, imagePath, text)
    await updateMaterial(id, { ocr_text: nextOcr || null })
    await regenerateAutoTags(id)
  }

  async function deleteMaterial(id: string, permanent = false) {
    if (permanent) {
      await hardDeleteMaterials([id])
    } else {
      await softDeleteMaterials([id])
    }
  }

  async function softDeleteMaterials(ids: string[]) {
    if (!ids.length) return
    await window.electronAPI.softDeleteMaterials(ids)
    for (const id of ids) {
      if (selectedMaterialId.value === id) {
        selectedMaterialId.value = null
      }
    }
    await loadMaterials()
  }

  async function restoreMaterial(id: string) {
    await restoreMaterials([id])
  }

  async function restoreMaterials(ids: string[]) {
    if (!ids.length) return
    await window.electronAPI.restoreMaterials(ids)
    if (selectedMaterialId.value && ids.includes(selectedMaterialId.value)) {
      selectedMaterialId.value = null
    }
    await loadMaterials()
  }

  async function hardDeleteMaterials(ids: string[]) {
    if (!ids.length) return
    await window.electronAPI.hardDeleteMaterials(ids)
    for (const id of ids) {
      if (selectedMaterialId.value === id) {
        selectedMaterialId.value = null
      }
    }
    await loadMaterials()
  }

  async function emptyTrash() {
    await window.electronAPI.emptyTrash()
    selectedMaterialId.value = null
    await loadMaterials()
  }

  async function exportMaterials(ids: string[]): Promise<ExportResult | null> {
    if (!ids.length) throw new Error('未选择要导出的素材')
    if (activeNav.value === 'trash') throw new Error('回收站内素材不可导出')

    const result = await window.electronAPI.openFileDialog({
      title: '选择导出目录',
      properties: ['openDirectory', 'createDirectory']
    })
    if (result.canceled || !result.filePaths?.length) return null
    return window.electronAPI.exportMaterials(ids, result.filePaths[0])
  }

  async function addTag(materialId: string, tagName: string) {
    const trimmed = tagName.trim()
    if (!trimmed) return false
    await window.electronAPI.addTag({ materialId, tagName: trimmed })
    await loadMaterials()
    return true
  }

  async function removeTag(materialId: string, tagName: string) {
    await window.electronAPI.removeTag({ materialId, tagName })
    await loadMaterials()
  }

  async function regenerateAutoTags(materialId: string) {
    const detail = await getMaterialDetail(materialId)
    if (!detail) return

    const autoTags = suggestAutoTags({
      type: detail.type,
      title: detail.title,
      content: detail.content,
      ocrText: detail.ocr_text,
      webTitle: detail.web_capture?.web_title
    })

    await window.electronAPI.replaceAutoTags({ materialId, tags: autoTags })
  }

  async function recomputeType(materialId: string) {
    const detail = await getMaterialDetail(materialId)
    if (!detail) return

    const hasText = !!detail.content?.replace(/<[^>]+>/g, '').trim()
    const hasImage = detail.files.some((f) => f.file_type === 'image')
    const hasAudio = detail.files.some((f) => f.file_type === 'audio')
    const hasWeb = !!detail.web_capture
    const kindCount = [hasText, hasImage, hasAudio, hasWeb].filter(Boolean).length

    let type: MaterialType = 'text'
    if (kindCount >= 2) type = 'mixed'
    else if (hasImage) type = 'image'
    else if (hasAudio) type = 'audio'
    else if (hasWeb) type = 'web'

    await window.electronAPI.setMaterialType({ id: materialId, type })
  }

  async function importImageFiles(savedFiles: SavedFileInfo[], materialId: string | null = null) {
    if (!savedFiles.length) return null
    let targetId = materialId

    if (!targetId) {
      targetId = uuidv4()
      const folder = activeNav.value === 'folder' ? currentFolderId.value : null
      const title = savedFiles[0].originalName.replace(/\.[^.]+$/, '') || '图片素材'
      await window.electronAPI.createMaterial({
        id: targetId,
        type: 'image',
        title,
        content: null,
        folderId: folder
      })
    }

    for (const file of savedFiles) {
      await window.electronAPI.addMaterialFile({
        materialId: targetId,
        fileType: 'image',
        fileName: file.originalName,
        filePath: file.relativePath,
        fileSize: file.fileSize
      })
    }

    await recomputeType(targetId)
    await regenerateAutoTags(targetId)
    await loadMaterials()
    selectedMaterialId.value = targetId
    return targetId
  }

  async function ingestImageFiles(files: File[], folderId: string | null = null) {
    const images = files.filter(
      (f) => f.type.startsWith('image/') || /\.(png|jpe?g|gif|webp)$/i.test(f.name)
    )
    if (!images.length) return null

    const savedFiles: SavedFileInfo[] = []
    for (const file of images) {
      const bytes = new Uint8Array(await file.arrayBuffer())
      const saved = await window.electronAPI.fileUpload({
        name: file.name || `paste-${Date.now()}.png`,
        data: Array.from(bytes),
        type: 'image'
      })
      savedFiles.push(saved)
    }

    return importImageFiles(savedFiles, folderId)
  }

  async function importImagesFromDialog(folderId: string | null = null) {
    if (activeNav.value === 'trash') {
      activeNav.value = 'all'
      currentFolderId.value = null
    }
    const result = await window.electronAPI.openFileDialog({
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp'] }]
    })
    if (result.canceled || !result.filePaths.length) return null
    const savedFiles = await window.electronAPI.fileImportPaths(result.filePaths, 'image')
    return importImageFiles(savedFiles, folderId)
  }

  async function removeImageFile(fileId: number, materialId: string) {
    const filePath = await window.electronAPI.getMaterialFilePath({ id: fileId, materialId })

    if (filePath) {
      await window.electronAPI.fileDelete(filePath)
      const detail = await getMaterialDetail(materialId)
      if (detail?.ocr_text) {
        const nextOcr = removeOcrSegment(detail.ocr_text, filePath)
        await window.electronAPI.updateMaterial({
          id: materialId,
          patch: { ocr_text: nextOcr }
        })
      }
    }

    await window.electronAPI.deleteMaterialFile({ id: fileId, materialId })
    await recomputeType(materialId)
    await loadMaterials()
  }

  async function importAudioFiles(savedFiles: SavedFileInfo[], materialId: string | null = null) {
    if (!savedFiles.length) return null
    let targetId = materialId

    if (!targetId) {
      targetId = uuidv4()
      const folder = activeNav.value === 'folder' ? currentFolderId.value : null
      const title = savedFiles[0].originalName.replace(/\.[^.]+$/, '') || '语音素材'
      await window.electronAPI.createMaterial({
        id: targetId,
        type: 'audio',
        title,
        content: null,
        folderId: folder
      })
    }

    for (const file of savedFiles) {
      await window.electronAPI.addMaterialFile({
        materialId: targetId,
        fileType: 'audio',
        fileName: file.originalName,
        filePath: file.relativePath,
        fileSize: file.fileSize
      })
    }

    await recomputeType(targetId)
    await regenerateAutoTags(targetId)
    await loadMaterials()
    selectedMaterialId.value = targetId
    return targetId
  }

  async function importAudiosFromDialog(folderId: string | null = null) {
    if (activeNav.value === 'trash') {
      activeNav.value = 'all'
      currentFolderId.value = null
    }
    const result = await window.electronAPI.openFileDialog({
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: '音频', extensions: ['mp3', 'wav'] }]
    })
    if (result.canceled || !result.filePaths.length) return null

    const skipped = result.filePaths.filter((p) => !/\.(mp3|wav)$/i.test(p))
    if (skipped.length) {
      console.warn('Skipped unsupported audio files:', skipped)
    }
    const supported = result.filePaths.filter((p) => /\.(mp3|wav)$/i.test(p))
    if (!supported.length) return null

    const savedFiles = await window.electronAPI.fileImportPaths(supported, 'audio')
    return importAudioFiles(savedFiles, folderId)
  }

  async function removeAudioFile(fileId: number, materialId: string) {
    const filePath = await window.electronAPI.getMaterialFilePath({ id: fileId, materialId })
    if (filePath) {
      await window.electronAPI.fileDelete(filePath)
    }
    await window.electronAPI.deleteMaterialFile({ id: fileId, materialId })
    await recomputeType(materialId)
    await loadMaterials()
  }

  async function createWebMaterial(url: string, materialId: string | null = null) {
    const capture = await window.electronAPI.webCapture(url)

    let id = materialId
    const folder = activeNav.value === 'folder' ? currentFolderId.value : null
    const title = capture.title || url
    const contentHtml = capture.content ? formatPlainTextToHtml(capture.content) : null
    const placeholder = '<p><br></p>'

    if (!id) {
      id = uuidv4()
      await window.electronAPI.createMaterial({
        id,
        type: 'web',
        title,
        content: placeholder,
        folderId: folder
      })
    } else {
      const detail = await getMaterialDetail(id)
      const finalTitle =
        detail?.title && detail.title !== '未命名笔记' && !/^未命名笔记\s/.test(detail.title)
          ? detail.title
          : title
      const hasContent = !!detail?.content?.replace(/<[^>]+>/g, '').trim()
      const finalContent = hasContent ? (detail?.content as string) : placeholder

      await window.electronAPI.updateMaterial({
        id,
        patch: { title: finalTitle, content: finalContent }
      })
      await window.electronAPI.removeWebCapture(id)
    }

    const coverImage = capture.coverImage || null
    await window.electronAPI.addWebCapture({
      materialId: id,
      url: capture.url,
      title: capture.title,
      description: capture.description,
      coverImage,
      body: contentHtml
    })

    await recomputeType(id)
    await regenerateAutoTags(id)
    await loadMaterials()
    selectedMaterialId.value = id
    return id
  }

  async function removeWebCapture(materialId: string) {
    await window.electronAPI.removeWebCapture(materialId)
    await recomputeType(materialId)
    await regenerateAutoTags(materialId)
    await loadMaterials()
  }

  async function createTextNote() {
    if (activeNav.value === 'trash' || activeNav.value === 'favorite') {
      activeNav.value = 'all'
      currentFolderId.value = null
    }
    const time = new Date().toLocaleTimeString('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    })
    const id = await createMaterial('text', {
      title: `未命名笔记 ${time}`,
      content: '<p><br></p>'
    })
    selectedMaterialId.value = id
    return id
  }

  async function moveToFolder(materialId: string, folderId: number | null) {
    await updateMaterial(materialId, { folder_id: folderId })
    await loadMaterials()
  }

  function setSelectedMaterial(id: string | null) {
    selectedMaterialId.value = id
  }

  function setSearchQuery(query: string) {
    searchQuery.value = query
  }

  function clearSearch() {
    if (searchTimer) clearTimeout(searchTimer)
    searchQuery.value = ''
    void loadMaterials()
  }

  function setCurrentFolderId(id: number | null) {
    currentFolderId.value = id
  }

  function setActiveNav(nav: ActiveNav, folderId: number | null = null) {
    activeNav.value = nav
    if (nav === 'folder') {
      currentFolderId.value = folderId
    } else {
      currentFolderId.value = null
    }
    if (nav === 'trash') {
      selectedMaterialId.value = null
    } else {
      const current = materials.value.find((m) => m.id === selectedMaterialId.value)
      if (current && current.is_deleted === 1) {
        selectedMaterialId.value = null
      }
    }
  }

  function toggleViewMode() {
    viewMode.value = viewMode.value === 'grid' ? 'list' : 'grid'
  }

  return {
    materials,
    selectedMaterialId,
    selectedMaterial,
    searchQuery,
    isSearching,
    currentFolderId,
    activeNav,
    viewMode,
    filteredMaterials,
    listTitle,
    favoriteMaterials,
    deletedMaterials,
    loadMaterials,
    getMaterialDetail,
    createMaterial,
    createTextNote,
    importImagesFromDialog,
    ingestImageFiles,
    removeImageFile,
    importAudiosFromDialog,
    removeAudioFile,
    createWebMaterial,
    removeWebCapture,
    recomputeType,
    regenerateAutoTags,
    saveOcrForImage,
    updateMaterial,
    deleteMaterial,
    softDeleteMaterials,
    restoreMaterial,
    restoreMaterials,
    hardDeleteMaterials,
    emptyTrash,
    exportMaterials,
    addTag,
    removeTag,
    moveToFolder,
    setSelectedMaterial,
    setSearchQuery,
    clearSearch,
    setCurrentFolderId,
    setActiveNav,
    toggleViewMode
  }
})

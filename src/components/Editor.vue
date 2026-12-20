<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import Quill from 'quill'
import 'quill/dist/quill.snow.css'
import AudioPlayer from './AudioPlayer.vue'
import ImagePreviewModal from './ImagePreviewModal.vue'
import { useMaterialStore } from '../stores/material'
import type { MaterialDetail, MaterialFile } from '../types'
import { resolveLocalFileUrl } from '../utils/fileUrl'
import { formatPlainTextToHtml, plainTextFromHtml, splitPlainTextToParagraphs } from '../utils/webContent'
import { sanitizeNoteHtml } from '../utils/sanitizeHtml'

const materialStore = useMaterialStore()

const editorHostRef = ref<HTMLDivElement | null>(null)
const titleInputRef = ref<HTMLInputElement | null>(null)
let quill: Quill | null = null
let saveTimer: ReturnType<typeof setTimeout> | null = null
let loadedMaterialId: string | null = null
let loadSeq = 0

const detail = ref<MaterialDetail | null>(null)
const title = ref('')
const loading = ref(false)
const isSettingContent = ref(false)
const saveStatus = ref<'saved' | 'saving' | 'unsaved' | 'error'>('saved')

const ocrText = ref('')
const showOcrModal = ref(false)
const ocrImagePath = ref('')
const ocrBusy = ref(false)
const ocrError = ref(false)
const ocrCopiedHint = ref('')

const newTagName = ref('')
const tagBusy = ref(false)

const showWebModal = ref(false)
const webUrl = ref('')
const webBusy = ref(false)
const webError = ref('')
const showWebBody = ref(true)

const previewOpen = ref(false)
const previewStartIndex = ref(0)
const previewImages = ref<{ id: number; name: string; relativePath: string; url: string }[]>([])
const imageUrls = ref<Record<number, string>>({})
const audioUrls = ref<Record<number, string>>({})
const activeAudioId = ref<number | null>(null)

const isTrash = computed(() => materialStore.activeNav === 'trash')
const imageFiles = computed(
  () => detail.value?.files.filter((f) => f.file_type === 'image') ?? []
)
const audioFiles = computed(
  () => detail.value?.files.filter((f) => f.file_type === 'audio') ?? []
)
const isEditable = computed(
  () => !isTrash.value && !!detail.value && detail.value.is_deleted !== 1
)
const showEditor = computed(() => isEditable.value)

const webParagraphs = computed(() => {
  const web = detail.value?.web_capture
  return web?.web_body ? splitPlainTextToParagraphs(plainTextFromHtml(web.web_body)) : []
})

const hasWebBody = computed(() => webParagraphs.value.length > 0)
const canShowWebBody = computed(
  () => !!detail.value?.web_capture && !!detail.value.web_capture.web_body && hasWebBody.value
)

function formatContentForEditor(material: MaterialDetail) {
  const web = material.web_capture
  let content = material.content || ''
  if (web?.web_body) return content
  if (web && content) {
    const plain = plainTextFromHtml(content)
    if (plain.length > 80 && !content.includes('</p><p>')) {
      content = formatPlainTextToHtml(plain)
    }
  }
  return content
}

function syncEditorContent() {
  if (!quill || !detail.value) return
  setEditorContent(formatContentForEditor(detail.value))
}

const saveStatusText = computed(() => {
  switch (saveStatus.value) {
    case 'saving':
      return '保存中…'
    case 'unsaved':
      return '未保存'
    case 'error':
      return '保存失败'
    default:
      return '已保存'
  }
})

async function loadImageUrls() {
  const urls: Record<number, string> = {}
  const list: { id: number; name: string; relativePath: string; url: string }[] = []
  for (const file of imageFiles.value) {
    const url = await resolveLocalFileUrl(file.file_path)
    urls[file.id] = url
    list.push({ id: file.id, name: file.file_name, relativePath: file.file_path, url })
  }
  imageUrls.value = urls
  previewImages.value = list
}

async function loadAudioUrls() {
  const urls: Record<number, string> = {}
  for (const file of audioFiles.value) {
    urls[file.id] = await resolveLocalFileUrl(file.file_path)
  }
  audioUrls.value = urls
}

async function refreshDetail() {
  activeAudioId.value = null
  if (materialStore.selectedMaterialId) {
    await loadMaterial(materialStore.selectedMaterialId)
  }
}

async function handleInsertImage() {
  if (isTrash.value) return
  try {
    const added = await materialStore.importImagesFromDialog(materialStore.selectedMaterialId)
    if (added) {
      await refreshDetail()
    }
  } catch (e) {
    console.error('[Editor] 插入图片失败', e)
    window.alert(e instanceof Error ? e.message : '插入图片失败')
  }
}

async function handleAddAudio() {
  if (isTrash.value) return
  try {
    const added = await materialStore.importAudiosFromDialog(materialStore.selectedMaterialId)
    if (added) {
      await refreshDetail()
    }
  } catch (e) {
    console.error('[Editor] 添加语音失败', e)
    window.alert(e instanceof Error ? e.message : '添加语音失败')
  }
}

function openWebModal() {
  if (isTrash.value || !materialStore.selectedMaterialId) return
  webUrl.value = ''
  webError.value = ''
  showWebModal.value = true
}

function closeWebModal() {
  if (webBusy.value) return
  showWebModal.value = false
}

async function submitWebModal() {
  if (isTrash.value || !materialStore.selectedMaterialId || webBusy.value) return
  const url = webUrl.value.trim()
  if (!url) {
    webError.value = '请输入网址'
    return
  }
  if (!/^https?:\/\//i.test(url)) {
    webError.value = '请输入以 http:// 或 https:// 开头的完整网址'
    return
  }
  webBusy.value = true
  webError.value = ''
  try {
    await materialStore.createWebMaterial(url, materialStore.selectedMaterialId)
    showWebModal.value = false
    webUrl.value = ''
    await refreshDetail()
  } catch (e) {
    webError.value = e instanceof Error ? e.message : '抓取失败'
  } finally {
    webBusy.value = false
  }
}

async function openWebLink() {
  const url = detail.value?.web_capture?.url
  if (url) {
    await window.electronAPI.openExternal(url)
  }
}

async function removeWebCapture() {
  if (!detail.value || isTrash.value) return
  if (window.confirm('确定移除网页信息？已保存的笔记正文将保留。')) {
    await materialStore.removeWebCapture(detail.value.id)
    await refreshDetail()
  }
}

function toggleWebBody() {
  showWebBody.value = !showWebBody.value
}

function hideBrokenImage(e: Event) {
  const target = e.target as HTMLImageElement
  target.style.display = 'none'
}

async function removeAudio(file: MaterialFile) {
  if (!detail.value || isTrash.value) return
  if (activeAudioId.value === file.id) activeAudioId.value = null
  await materialStore.removeAudioFile(file.id, detail.value.id)
  await refreshDetail()
}

function onAudioPlay(fileId: number) {
  activeAudioId.value = fileId
}

async function onPaste(e: ClipboardEvent) {
  if (!isEditable.value) return
  const target = e.target as HTMLElement | null
  if (target && target.closest('input, textarea') && !target.closest('.ql-editor')) {
    return
  }
  const files: File[] = []
  const items = e.clipboardData?.items
  if (items) {
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile()
        if (file) files.push(file)
      }
    }
    if (files.length) {
      e.preventDefault()
      await materialStore.ingestImageFiles(files, materialStore.selectedMaterialId)
      await refreshDetail()
    }
  }
}

async function removeImage(file: MaterialFile) {
  if (!detail.value || isTrash.value) return
  await materialStore.removeImageFile(file.id, detail.value.id)
  await refreshDetail()
}

function openImagePreview(index: number) {
  previewStartIndex.value = index
  previewOpen.value = true
}

function destroyEditor() {
  quill = null
  if (editorHostRef.value) editorHostRef.value.innerHTML = ''
}

function initEditor() {
  if (!editorHostRef.value) return
  if (quill && editorHostRef.value.querySelector('.ql-container')) return

  quill = null
  editorHostRef.value.innerHTML = ''

  const mount = document.createElement('div')
  mount.className = 'quill-mount flex-1 min-h-[10rem]'
  editorHostRef.value.appendChild(mount)

  quill = new Quill(mount, {
    theme: 'snow',
    modules: {
      toolbar: [
        [{ header: [1, 2, 3, false] }],
        ['bold', 'italic', 'underline', 'strike'],
        [{ list: 'ordered' }, { list: 'bullet' }],
        [{ indent: '-1' }, { indent: '+1' }],
        ['link'],
        ['clean']
      ]
    },
    placeholder: detail.value?.web_capture?.web_body
      ? '在此记录补充笔记、摘录或想法…'
      : '开始书写正文…'
  })

  quill.on('text-change', () => {
    if (!isSettingContent.value && !isTrash.value) {
      scheduleSave()
    }
  })
}

function setEditorContent(content: string) {
  if (!quill) return
  isSettingContent.value = true
  const sanitized = sanitizeNoteHtml(content || '')
  const isEmpty = !sanitized || sanitized === '<p><br></p>' || !sanitized.trim()
  quill.root.innerHTML = isEmpty ? '<p><br></p>' : sanitized
  isSettingContent.value = false
}

async function loadMaterial(id: string) {
  const seq = ++loadSeq
  destroyEditor()
  loading.value = true
  let next: MaterialDetail | null = null
  try {
    next = await materialStore.getMaterialDetail(id)
  } finally {
    if (seq === loadSeq) loading.value = false
  }
  if (seq !== loadSeq) return

  detail.value = next
  title.value = next?.title || ''
  loadedMaterialId = id

  await nextTick()
  if (seq !== loadSeq) return
  initEditor()
  syncEditorContent()

  if (detail.value?.web_capture?.web_body) {
    showWebBody.value = webParagraphs.value.join('').length < 600
  }

  await Promise.all([loadImageUrls(), loadAudioUrls()])
  if (seq !== loadSeq) return

  if (id === materialStore.selectedMaterialId) {
    saveStatus.value = 'saved'
    if (detail.value?.type === 'text') {
      await nextTick()
      titleInputRef.value?.focus()
    }
  }
}

async function saveCurrent() {
  if (saveTimer) {
    clearTimeout(saveTimer)
    saveTimer = null
  }
  const id = loadedMaterialId
  if (
    !id ||
    isTrash.value ||
    !detail.value ||
    detail.value.is_deleted === 1 ||
    detail.value.id !== id
  ) {
    return
  }

  if (!quill) {
    await materialStore.updateMaterial(id, { title: title.value })
    saveStatus.value = 'saved'
    return
  }

  saveStatus.value = 'saving'
  try {
    const html = quill.root.innerHTML
    await materialStore.updateMaterial(id, { title: title.value, content: html })
    saveStatus.value = 'saved'
  } catch {
    saveStatus.value = 'error'
  }
}

function scheduleSave() {
  saveStatus.value = 'unsaved'
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    void saveCurrent()
  }, 500)
}

function markDirty() {
  if (isEditable.value) scheduleSave()
}

async function toggleFavorite() {
  if (!detail.value || isTrash.value) return
  const next = detail.value.is_favorite === 1 ? 0 : 1
  await materialStore.updateMaterial(detail.value.id, { is_favorite: next })
  if (detail.value) detail.value.is_favorite = next
}

async function softDeleteCurrent() {
  if (!detail.value || isTrash.value) return
  if (window.confirm('将此素材移入回收站？可在回收站中恢复。')) {
    await saveCurrent()
    await materialStore.softDeleteMaterials([detail.value.id])
  }
}

async function restoreCurrent() {
  if (!detail.value || !isTrash.value) return
  await materialStore.restoreMaterials([detail.value.id])
}

async function hardDeleteCurrent() {
  if (!detail.value || !isTrash.value) return
  if (window.confirm('永久删除后无法恢复，本地文件也将一并删除。确定继续？')) {
    await materialStore.hardDeleteMaterials([detail.value.id])
  }
}

async function exportCurrent() {
  if (!detail.value || isTrash.value) return
  try {
    await saveCurrent()
    const result = await materialStore.exportMaterials([detail.value.id])
    if (!result) return
    const okCount = result.exported.length
    const failCount = result.failed.length
    if (failCount) {
      window.alert(
        `导出完成：成功 ${okCount}，失败 ${failCount}\n${result.failed[0]?.error || ''}`
      )
    } else {
      window.alert(`已导出到：\n${result.exported[0]?.folderPath || ''}`)
    }
  } catch (e) {
    window.alert(e instanceof Error ? e.message : '导出失败')
  }
}

function formatDateTime(value: string) {
  if (!value) return ''
  try {
    return new Date(value).toLocaleString('zh-CN')
  } catch {
    return value
  }
}

async function runOcr(imagePath: string) {
  if (!detail.value || isTrash.value || ocrBusy.value) return
  const materialId = detail.value.id
  ocrImagePath.value = imagePath
  showOcrModal.value = true
  ocrBusy.value = true
  ocrError.value = false
  ocrCopiedHint.value = ''
  ocrText.value = ''
  try {
    const text = await window.electronAPI.ocrRecognize(imagePath)
    ocrText.value = text || '（未识别到文字）'
    if (text.trim()) {
      await materialStore.saveOcrForImage(materialId, imagePath, text)
      if (materialStore.selectedMaterialId === materialId) {
        await refreshDetail()
      }
    }
  } catch (e) {
    ocrError.value = true
    ocrText.value = e instanceof Error ? e.message : '识别失败，请稍后重试'
  } finally {
    ocrBusy.value = false
  }
}

async function copyOcrText() {
  if (ocrBusy.value || ocrError.value || !ocrText.value) return
  try {
    await navigator.clipboard.writeText(ocrText.value)
    ocrCopiedHint.value = '已复制'
    setTimeout(() => {
      ocrCopiedHint.value = ''
    }, 1500)
  } catch {
    ocrCopiedHint.value = '复制失败'
  }
}

function insertOcrText() {
  if (ocrBusy.value || ocrError.value) return
  const text = ocrText.value.trim()
  if (!text || text === '（未识别到文字）') return

  if (!quill) initEditor()
  if (quill) {
    const len = quill.getLength()
    quill.insertText(len > 0 ? len - 1 : 0, text + '\n')
    scheduleSave()
  }
  showOcrModal.value = false
}

async function addTag() {
  if (!detail.value || isTrash.value || tagBusy.value) return
  const trimmed = newTagName.value.trim()
  if (!trimmed) return

  tagBusy.value = true
  try {
    await materialStore.addTag(detail.value.id, trimmed)
    newTagName.value = ''
    await refreshDetail()
  } finally {
    tagBusy.value = false
  }
}

async function removeTagItem(tagName: string) {
  if (!detail.value || isTrash.value || tagBusy.value) return
  tagBusy.value = true
  try {
    await materialStore.removeTag(detail.value.id, tagName)
    await refreshDetail()
  } finally {
    tagBusy.value = false
  }
}

async function regenerateTags() {
  if (!detail.value || isTrash.value || tagBusy.value) return
  tagBusy.value = true
  try {
    await materialStore.regenerateAutoTags(detail.value.id)
    await refreshDetail()
  } finally {
    tagBusy.value = false
  }
}

function onTagKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter') {
    e.preventDefault()
    void addTag()
  }
}

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function onGlobalKeydown(e: KeyboardEvent) {
  if ((e.ctrlKey || e.metaKey) && e.key === 's') {
    e.preventDefault()
    void saveCurrent()
  }
}

watch(
  () => materialStore.selectedMaterialId,
  async (id, oldId) => {
    if (oldId && oldId !== id) {
      await saveCurrent()
    }
    if (!id) {
      detail.value = null
      title.value = ''
      loadedMaterialId = null
      destroyEditor()
      return
    }
    await loadMaterial(id)
  }
)

watch(showEditor, async (show) => {
  if (!show) {
    destroyEditor()
    return
  }
  if (!loading.value) {
    await nextTick()
    initEditor()
    syncEditorContent()
  }
})

onMounted(() => {
  window.addEventListener('keydown', onGlobalKeydown)
  window.addEventListener('paste', onPaste)
  if (materialStore.selectedMaterialId) {
    void loadMaterial(materialStore.selectedMaterialId)
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onGlobalKeydown)
  window.removeEventListener('paste', onPaste)
  void saveCurrent()
  destroyEditor()
})
</script>

<template>
  <div
    v-if="materialStore.selectedMaterialId"
    class="h-full min-h-0 bg-white dark:bg-gray-900 border-t border-gray-200 dark:border-gray-800 flex flex-col"
    style="-webkit-app-region: no-drag"
  >
    <div
      class="flex items-center justify-between px-4 py-3 border-b border-gray-200 dark:border-gray-800 shrink-0"
    >
      <div class="flex items-center gap-4 min-w-0 flex-1">
        <input
          ref="titleInputRef"
          v-model="title"
          type="text"
          class="text-lg font-semibold bg-transparent text-gray-800 dark:text-white focus:outline-none min-w-0 flex-1"
          placeholder="输入标题..."
          :readonly="!isEditable"
          @input="markDirty"
        />
        <button
          v-if="!isTrash"
          type="button"
          class="flex items-center gap-2 px-3 py-1.5 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-lg text-gray-600 dark:text-gray-300 text-sm transition-colors shrink-0"
          @click="toggleFavorite"
        >
          <svg
            class="w-4 h-4"
            :class="detail?.is_favorite === 1 ? 'text-yellow-500 fill-current' : 'text-gray-400'"
            viewBox="0 0 24 24"
          >
            <path
              d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
            />
          </svg>
          {{ detail?.is_favorite === 1 ? '已收藏' : '收藏' }}
        </button>
        <span
          class="text-xs shrink-0"
          :class="{
            'text-gray-400': saveStatus === 'saved',
            'text-primary-500': saveStatus === 'saving',
            'text-amber-500': saveStatus === 'unsaved',
            'text-red-500': saveStatus === 'error'
          }"
        >
          {{ isTrash ? '只读' : saveStatusText }}
        </span>
      </div>

      <div v-if="isTrash" class="flex items-center gap-2 shrink-0 ml-3">
        <button
          type="button"
          class="px-3 py-2 bg-primary-500 hover:bg-primary-600 text-white rounded-lg text-sm transition-colors"
          @click="restoreCurrent"
        >
          恢复
        </button>
        <button
          type="button"
          class="px-3 py-2 bg-red-500 hover:bg-red-600 text-white rounded-lg text-sm transition-colors"
          @click="hardDeleteCurrent"
        >
          永久删除
        </button>
      </div>
      <div v-else-if="isEditable" class="flex items-center gap-2 shrink-0 ml-3">
        <button
          type="button"
          class="px-3 py-2 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg text-sm transition-colors"
          title="插入图片"
          @click="handleInsertImage"
        >
          插入图片
        </button>
        <button
          type="button"
          class="px-3 py-2 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg text-sm transition-colors"
          title="添加语音"
          @click="handleAddAudio"
        >
          添加语音
        </button>
        <button
          type="button"
          class="px-3 py-2 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg text-sm transition-colors"
          title="关联网页"
          @click="openWebModal"
        >
          网页
        </button>
        <button
          type="button"
          class="px-3 py-2 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg text-sm transition-colors"
          title="导出到本地文件夹"
          @click="exportCurrent"
        >
          导出
        </button>
        <button
          type="button"
          class="px-3 py-2 text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 hover:bg-red-100 dark:hover:bg-red-900/40 rounded-lg text-sm transition-colors"
          title="移入回收站"
          @click="softDeleteCurrent"
        >
          删除
        </button>
        <button
          type="button"
          class="px-4 py-2 bg-primary-500 hover:bg-primary-600 text-white rounded-lg text-sm font-medium transition-colors"
          @click="saveCurrent"
        >
          保存
        </button>
      </div>
    </div>

    <div
      v-if="isTrash && detail"
      class="px-4 py-2 bg-amber-50 dark:bg-amber-900/20 border-b border-amber-100 dark:border-amber-900/40 text-xs text-amber-700 dark:text-amber-300 shrink-0"
    >
      回收站只读
      <span v-if="detail.deleted_at"> · 删除于 {{ formatDateTime(detail.deleted_at) }}</span>
      · 原文件夹已删时恢复后将变为未分类
    </div>

    <div class="flex-1 flex min-h-0 overflow-hidden">
      <div class="flex-1 overflow-y-auto p-4 min-h-0 flex flex-col">
        <div v-if="loading" class="flex items-center justify-center flex-1 text-gray-500">
          <svg class="animate-spin h-8 w-8 text-primary-500" fill="none" viewBox="0 0 24 24">
            <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" />
            <path
              class="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
            />
          </svg>
        </div>

        <template v-else>
          <div
            v-if="detail?.web_capture"
            class="mb-4 rounded-xl border border-gray-200 dark:border-gray-700 bg-gradient-to-r from-gray-50 to-white dark:from-gray-800/80 dark:to-gray-900/40 overflow-hidden"
          >
            <div class="p-3 flex gap-3">
              <img
                v-if="detail.web_capture.cover_image_url"
                :src="detail.web_capture.cover_image_url"
                alt="封面"
                class="w-16 h-16 object-cover rounded-lg shrink-0 bg-gray-200 dark:bg-gray-700"
                @error="hideBrokenImage"
              />
              <div
                v-else
                class="w-16 h-16 rounded-lg shrink-0 bg-primary-50 dark:bg-primary-900/30 flex items-center justify-center"
              >
                <svg
                  class="w-7 h-7 text-primary-500"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    stroke-width="1.5"
                    d="M12 21a9.004 9.004 0 008.716-6.747M12 21a9.004 9.004 0 01-8.716-6.747M12 21c2.485 0 4.5-4.03 4.5-9S14.485 3 12 3m0 18c-2.485 0-4.5-4.03-4.5-9S9.515 3 12 3m0 0a8.997 8.997 0 017.843 4.582M12 3a8.997 8.997 0 00-7.843 4.582m15.686 0A11.953 11.953 0 0112 10.5c-2.998 0-5.74-1.1-7.843-2.918m15.686 0A8.959 8.959 0 0121 12c0 .778-.099 1.533-.284 2.253m0 0A17.919 17.919 0 0112 16.5a17.92 17.92 0 01-8.716-2.747m0 0A8.966 8.966 0 013 12c0-1.636.402-3.18 1.12-4.553"
                  />
                </svg>
              </div>
              <div class="min-w-0 flex-1">
                <div class="flex items-start justify-between gap-2">
                  <p class="text-sm font-semibold text-gray-800 dark:text-white line-clamp-2">
                    {{ detail.web_capture.web_title || title }}
                  </p>
                  <button
                    v-if="!isTrash"
                    type="button"
                    class="text-xs text-gray-400 hover:text-red-500 shrink-0 px-1"
                    @click="removeWebCapture"
                  >
                    移除
                  </button>
                </div>
                <p
                  v-if="detail.web_capture.web_description"
                  class="text-xs text-gray-500 dark:text-gray-400 mt-1 line-clamp-2"
                >
                  {{ detail.web_capture.web_description }}
                </p>
                <button
                  type="button"
                  class="inline-flex items-center gap-1 text-xs text-primary-500 hover:text-primary-600 mt-2 break-all text-left"
                  @click="openWebLink"
                >
                  <svg
                    class="w-3.5 h-3.5 shrink-0"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      stroke-width="2"
                      d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"
                    />
                  </svg>
                  {{ detail.web_capture.url }}
                </button>
              </div>
            </div>

            <div v-if="hasWebBody" class="border-t border-gray-200 dark:border-gray-700">
              <button
                type="button"
                class="w-full flex items-center justify-between px-3 py-2 text-xs text-gray-600 dark:text-gray-300 hover:bg-gray-100/80 dark:hover:bg-gray-800/60 transition-colors"
                @click="toggleWebBody"
              >
                <span class="font-medium">网页正文 · {{ webParagraphs.length }} 段</span>
                <svg
                  class="w-4 h-4 transition-transform"
                  :class="showWebBody ? 'rotate-180' : ''"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    stroke-width="2"
                    d="M19 9l-7 7-7-7"
                  />
                </svg>
              </button>
              <div
                v-show="showWebBody"
                class="px-4 pb-4 max-h-56 overflow-y-auto text-sm leading-relaxed text-gray-700 dark:text-gray-300 space-y-3"
              >
                <p v-for="(paragraph, index) in webParagraphs" :key="index">
                  {{ paragraph }}
                </p>
              </div>
            </div>
          </div>

          <div v-if="showEditor && detail?.web_capture?.web_body" class="mb-2">
            <h4
              class="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider"
            >
              我的笔记
            </h4>
          </div>

          <div
            v-if="showEditor"
            ref="editorHostRef"
            class="quill-host flex-1 min-h-[14rem] flex flex-col min-w-0"
          ></div>

          <div
            v-if="imageFiles.length > 0"
            class="mt-4"
            :class="showEditor ? '' : 'flex-1'"
          >
            <h4
              class="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2"
            >
              图片
            </h4>
            <div class="grid grid-cols-2 md:grid-cols-3 gap-3">
              <div
                v-for="(file, index) in imageFiles"
                :key="file.id"
                class="group relative aspect-square rounded-lg overflow-hidden bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700"
              >
                <img
                  v-if="imageUrls[file.id]"
                  :src="imageUrls[file.id]"
                  :alt="file.file_name"
                  class="w-full h-full object-cover cursor-pointer"
                  @click="openImagePreview(index)"
                />
                <div
                  v-if="isEditable"
                  class="absolute top-1 right-1 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  <button
                    type="button"
                    class="p-1 bg-black/50 text-white rounded"
                    title="OCR"
                    @click.stop="runOcr(file.file_path)"
                  >
                    OCR
                  </button>
                  <button
                    type="button"
                    class="p-1 bg-black/50 text-white rounded"
                    title="删除"
                    @click.stop="removeImage(file)"
                  >
                    ×
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div v-if="audioFiles.length > 0" class="mt-4">
            <div class="flex items-center justify-between mb-2">
              <h4
                class="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider"
              >
                语音
              </h4>
            </div>
            <div class="space-y-3">
              <div v-for="file in audioFiles" :key="file.id" class="relative group">
                <AudioPlayer
                  v-if="audioUrls[file.id]"
                  :file-id="file.id"
                  :name="file.file_name"
                  :src="audioUrls[file.id]"
                  :active="activeAudioId === file.id"
                  :readonly="isTrash"
                  @play="onAudioPlay"
                />
                <button
                  v-if="isEditable"
                  type="button"
                  class="absolute top-2 right-2 p-1 text-gray-400 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                  title="删除语音"
                  @click="removeAudio(file)"
                >
                  ×
                </button>
              </div>
            </div>
          </div>

          <div
            v-if="
              !isEditable &&
              imageFiles.length === 0 &&
              audioFiles.length === 0 &&
              !detail?.web_capture
            "
            class="flex flex-col items-center justify-center flex-1 text-gray-500 dark:text-gray-400"
          >
            <p class="text-sm">暂无内容</p>
          </div>
        </template>
      </div>

      <div
        v-if="detail && isEditable"
        class="w-56 border-l border-gray-200 dark:border-gray-800 overflow-y-auto p-3 shrink-0"
      >
        <div class="mb-4">
          <div class="flex items-center justify-between mb-2">
            <h4
              class="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider"
            >
              标签
            </h4>
            <button
              type="button"
              class="text-[10px] text-primary-500 hover:text-primary-600 disabled:opacity-40"
              :disabled="tagBusy"
              title="仅重新生成自动标签，手动标签保留"
              @click="regenerateTags"
            >
              重新生成
            </button>
          </div>

          <div v-if="detail.tags?.length" class="flex flex-wrap gap-1.5 mb-2">
            <span
              v-for="tag in detail.tags"
              :key="tag.tag_name"
              class="px-2 py-1 text-xs rounded-full flex items-center gap-1"
              :class="
                tag.is_auto
                  ? 'bg-primary-50 dark:bg-primary-900/20 text-primary-600 dark:text-primary-300 border border-dashed border-primary-200 dark:border-primary-800'
                  : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300'
              "
              :title="tag.is_auto ? '自动标签' : '手动标签'"
            >
              {{ tag.tag_name }}
              <button
                type="button"
                class="hover:text-red-500"
                @click="removeTagItem(tag.tag_name)"
              >
                <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    stroke-width="2"
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </span>
          </div>
          <p v-else class="text-xs text-gray-400 mb-2">暂无标签</p>

          <div class="flex gap-1">
            <input
              v-model="newTagName"
              type="text"
              maxlength="20"
              placeholder="添加标签"
              class="flex-1 min-w-0 px-2 py-1 text-xs rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"
              :disabled="tagBusy"
              @keydown="onTagKeydown"
            />
            <button
              type="button"
              class="px-2 py-1 text-xs bg-gray-100 dark:bg-gray-800 rounded hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-40"
              :disabled="tagBusy || !newTagName.trim()"
              @click="addTag"
            >
              添加
            </button>
          </div>
        </div>

        <div v-if="detail.files?.length > 0">
          <h4
            class="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2"
          >
            附件
          </h4>
          <div class="space-y-2">
            <div
              v-for="file in detail.files"
              :key="file.id"
              class="flex items-center gap-2 p-2 bg-gray-50 dark:bg-gray-800 rounded-lg"
            >
              <div
                class="w-8 h-8 rounded bg-gray-200 dark:bg-gray-700 flex items-center justify-center"
              >
                <svg
                  v-if="file.file_type === 'image'"
                  class="w-4 h-4 text-green-500"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    stroke-width="2"
                    d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
                  />
                </svg>
                <svg
                  v-else
                  class="w-4 h-4 text-purple-500"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    stroke-width="2"
                    d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3"
                  />
                </svg>
              </div>
              <div class="flex-1 min-w-0">
                <p class="text-xs text-gray-700 dark:text-gray-300 truncate">{{ file.file_name }}</p>
                <p class="text-xs text-gray-400">{{ formatFileSize(file.file_size || 0) }}</p>
              </div>
              <button
                v-if="file.file_type === 'image' && isEditable"
                type="button"
                class="p-1 hover:bg-gray-200 dark:hover:bg-gray-700 rounded text-gray-500 hover:text-primary-500"
                title="OCR 文字提取"
                @click="runOcr(file.file_path)"
              >
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    stroke-width="2"
                    d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                  />
                </svg>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <ImagePreviewModal
      v-if="previewOpen"
      :images="previewImages"
      :start-index="previewStartIndex"
      @close="previewOpen = false"
    />

    <Teleport to="body">
      <div
        v-if="showOcrModal"
        class="fixed inset-0 bg-black/50 flex items-center justify-center z-50"
        @click.self="!ocrBusy && (showOcrModal = false)"
      >
        <div class="bg-white dark:bg-gray-800 rounded-lg p-6 w-[600px] max-h-[80vh] overflow-hidden flex flex-col shadow-xl">
          <div class="flex items-center justify-between mb-4">
            <div>
              <h3 class="text-lg font-semibold text-gray-800 dark:text-white">OCR 识别结果</h3>
              <p class="text-xs text-gray-400 mt-0.5 truncate max-w-[28rem]">{{ ocrImagePath }}</p>
            </div>
            <button
              type="button"
              class="p-1 hover:bg-gray-200 dark:hover:bg-gray-700 rounded disabled:opacity-40"
              :disabled="ocrBusy"
              @click="showOcrModal = false"
            >
              <svg class="w-5 h-5 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  d="M6 18L18 6M6 6l12 12"
                />
              </svg>
            </button>
          </div>

          <div
            class="flex-1 overflow-y-auto bg-gray-100 dark:bg-gray-900 rounded-lg p-4 min-h-[8rem]"
          >
            <p v-if="ocrBusy" class="text-gray-500 dark:text-gray-400">
              正在识别…首次会下载中文语言包，请稍候
            </p>
            <p
              v-else
              class="whitespace-pre-wrap"
              :class="ocrError ? 'text-red-500' : 'text-gray-700 dark:text-gray-300'"
            >
              {{ ocrText }}
            </p>
          </div>

          <p v-if="!ocrBusy && !ocrError && ocrText" class="text-xs text-gray-400 mt-2">
            已写入本地索引（ocr_text），可供后续检索
            <span v-if="ocrCopiedHint" class="ml-2 text-primary-500">{{ ocrCopiedHint }}</span>
          </p>

          <div class="flex gap-3 mt-4">
            <button
              type="button"
              class="flex-1 px-4 py-2 border border-gray-300 dark:border-gray-700 rounded-md disabled:opacity-40"
              :disabled="ocrBusy"
              @click="showOcrModal = false"
            >
              关闭
            </button>
            <button
              type="button"
              class="flex-1 px-4 py-2 border border-gray-300 dark:border-gray-700 rounded-md disabled:opacity-40"
              :disabled="ocrBusy || ocrError || !ocrText"
              @click="copyOcrText"
            >
              复制
            </button>
            <button
              type="button"
              class="flex-1 px-4 py-2 bg-primary-500 hover:bg-primary-600 text-white rounded-md disabled:opacity-40"
              :disabled="ocrBusy || ocrError || !ocrText"
              @click="insertOcrText"
            >
              插入到笔记
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <Teleport to="body">
      <div
        v-if="showWebModal"
        class="fixed inset-0 bg-black/50 flex items-center justify-center z-50"
        @click.self="closeWebModal"
      >
        <div class="bg-white dark:bg-gray-800 rounded-lg p-6 w-[28rem] shadow-xl">
          <h3 class="text-lg font-semibold text-gray-800 dark:text-white mb-2">关联网页</h3>
          <p class="text-sm text-gray-500 dark:text-gray-400 mb-4">
            输入网址，抓取标题、正文与首图并关联到当前笔记。
          </p>
          <input
            v-model="webUrl"
            type="url"
            class="w-full px-4 py-2 border border-gray-300 dark:border-gray-700 rounded-md bg-white dark:bg-gray-900 text-gray-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500"
            placeholder="https://example.com/article"
            :disabled="webBusy"
            @keyup.enter="submitWebModal"
          />
          <p v-if="webError" class="text-sm text-red-500 mt-2">{{ webError }}</p>
          <div v-if="webBusy" class="mt-3">
            <div class="h-1.5 bg-gray-200 dark:bg-gray-700 rounded overflow-hidden">
              <div class="h-full w-1/2 bg-primary-500 animate-pulse rounded"></div>
            </div>
            <p class="text-xs text-gray-500 mt-2">正在抓取，请稍候…</p>
          </div>
          <div class="flex gap-3 mt-4">
            <button
              type="button"
              class="flex-1 px-4 py-2 border border-gray-300 dark:border-gray-700 rounded-md"
              :disabled="webBusy"
              @click="showWebModal = false"
            >
              取消
            </button>
            <button
              type="button"
              class="flex-1 px-4 py-2 bg-primary-500 hover:bg-primary-600 text-white rounded-md disabled:opacity-50"
              :disabled="webBusy"
              @click="submitWebModal"
            >
              {{ webBusy ? '抓取中…' : '抓取并关联' }}
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.quill-host {
  -webkit-app-region: no-drag;
  display: flex;
  flex-direction: column;
}

.quill-host :deep(.ql-toolbar.ql-snow) {
  border-color: #e5e7eb;
  border-radius: 0.5rem 0.5rem 0 0;
  flex-shrink: 0;
  display: block;
}

.quill-host :deep(.ql-container.ql-snow) {
  border-color: #e5e7eb;
  border-radius: 0 0 0.5rem 0.5rem;
  flex: 1 1 auto;
  min-height: 10rem;
  display: flex;
  flex-direction: column;
  font-size: 15px;
}

.quill-host :deep(.ql-editor) {
  flex: 1 1 auto;
  min-height: 10rem;
  overflow-y: auto;
  cursor: text;
  line-height: 1.75;
  padding: 1rem 1.1rem;
}

.quill-host :deep(.ql-editor p) {
  margin-bottom: 0.65em;
}

.quill-host :deep(.ql-editor p:last-child) {
  margin-bottom: 0;
}

.dark .quill-host :deep(.ql-toolbar.ql-snow),
.dark .quill-host :deep(.ql-container.ql-snow) {
  border-color: #374151;
}

.dark .quill-host :deep(.ql-editor) {
  color: #e5e7eb;
}

.dark .quill-host :deep(.ql-stroke) {
  stroke: #9ca3af;
}

.dark .quill-host :deep(.ql-fill) {
  fill: #9ca3af;
}

.dark .quill-host :deep(.ql-picker) {
  color: #d1d5db;
}
</style>

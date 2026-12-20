<script setup lang="ts">
import { onMounted, ref } from 'vue'
import FolderTreeItem from './FolderTreeItem.vue'
import SettingsModal from './SettingsModal.vue'
import { useFolderStore } from '../stores/folder'
import { useMaterialStore } from '../stores/material'
import { useSettingStore } from '../stores/setting'

const MATERIAL_DRAG_TYPE = 'application/x-mindvault-material'

const folderStore = useFolderStore()
const materialStore = useMaterialStore()
const settingStore = useSettingStore()

const showCreateFolder = ref(false)
const newFolderName = ref('')
const createParentId = ref<number | null>(null)

const showRenameFolder = ref(false)
const renameFolderId = ref<number | null>(null)
const renameFolderName = ref('')

const showDeleteFolder = ref(false)
const deleteFolderId = ref<number | null>(null)

const showWebCapture = ref(false)
const webUrl = ref('')
const webError = ref('')
const webBusy = ref(false)

const showSettings = ref(false)

const draggingFolderId = ref<number | null>(null)
const dropTargetFolderId = ref<number | null>(null)
const invalidDropFolderId = ref<number | null>(null)
const isDragOverInbox = ref(false)

onMounted(async () => {
  if (!window.electronAPI) {
    window.alert('应用接口未就绪（preload 未加载），请重启应用')
    return
  }
  try {
    await folderStore.loadFolders()
    await materialStore.loadMaterials()
  } catch (e) {
    console.error('[Sidebar] 初始化失败', e)
    window.alert(e instanceof Error ? e.message : '初始化失败')
  }
})

async function handleCreate(type: 'text' | 'image' | 'audio' | 'web') {
  if (!window.electronAPI) {
    window.alert('应用接口未就绪，请重启应用')
    return
  }
  try {
    if (type === 'text') {
      await materialStore.createTextNote()
      return
    }
    if (type === 'image') {
      await materialStore.importImagesFromDialog()
      return
    }
    if (type === 'audio') {
      await materialStore.importAudiosFromDialog()
      return
    }
    if (type === 'web') {
      webUrl.value = ''
      webError.value = ''
      showWebCapture.value = true
    }
  } catch (e) {
    console.error('[Sidebar] 创建素材失败', type, e)
    window.alert(e instanceof Error ? e.message : '操作失败')
  }
}

function closeWebModal() {
  if (webBusy.value) return
  showWebCapture.value = false
}

async function submitWebCapture() {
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
    await materialStore.createWebMaterial(url)
    showWebCapture.value = false
    webUrl.value = ''
  } catch (e) {
    webError.value = e instanceof Error ? e.message : '抓取失败'
  } finally {
    webBusy.value = false
  }
}

function selectAll() {
  folderStore.setSelectedFolder(null)
  materialStore.setActiveNav('all')
}

function selectFavorite() {
  folderStore.setSelectedFolder(null)
  materialStore.setActiveNav('favorite')
}

function selectTrash() {
  folderStore.setSelectedFolder(null)
  materialStore.setActiveNav('trash')
}

function selectFolder(id: number) {
  folderStore.setSelectedFolder(id)
  materialStore.setActiveNav('folder', id)
}

function openCreateFolder(parentId: number | null = null) {
  newFolderName.value = ''
  createParentId.value = parentId
  showCreateFolder.value = true
}

async function submitCreateFolder() {
  if (!newFolderName.value.trim()) return
  await folderStore.createFolder(newFolderName.value.trim(), createParentId.value)
  showCreateFolder.value = false
}

function openRenameFolder(id: number) {
  const folder = folderStore.getFolderById(id)
  if (folder) {
    renameFolderId.value = id
    renameFolderName.value = folder.name
    showRenameFolder.value = true
  }
}

async function submitRenameFolder() {
  if (renameFolderId.value !== null && renameFolderName.value.trim()) {
    await folderStore.updateFolder(renameFolderId.value, renameFolderName.value.trim())
    showRenameFolder.value = false
  }
}

function openDeleteFolder(id: number) {
  deleteFolderId.value = id
  showDeleteFolder.value = true
}

async function confirmDeleteFolder() {
  if (deleteFolderId.value === null) return
  const id = deleteFolderId.value
  await folderStore.deleteFolder(id)
  if (materialStore.activeNav === 'folder' && materialStore.currentFolderId === id) {
    materialStore.setActiveNav('all')
    folderStore.setSelectedFolder(null)
  }
  showDeleteFolder.value = false
  deleteFolderId.value = null
}

function resetDragState() {
  draggingFolderId.value = null
  dropTargetFolderId.value = null
  invalidDropFolderId.value = null
  isDragOverInbox.value = false
}

function onFolderDragStart(id: number) {
  draggingFolderId.value = id
}

function onFolderDragOver(folderId: number) {
  if (draggingFolderId.value !== null) {
    if (folderStore.canMoveFolder(draggingFolderId.value, folderId)) {
      dropTargetFolderId.value = folderId
      invalidDropFolderId.value = null
    } else {
      invalidDropFolderId.value = folderId
      dropTargetFolderId.value = null
    }
    return
  }
  dropTargetFolderId.value = folderId
  invalidDropFolderId.value = null
}

async function onFolderDrop(folderId: number) {
  if (draggingFolderId.value !== null && draggingFolderId.value !== folderId) {
    await folderStore.moveFolder(draggingFolderId.value, folderId)
  }
  resetDragState()
}

async function onMaterialDrop(materialId: string, folderId: number) {
  await materialStore.moveToFolder(materialId, folderId)
  resetDragState()
}

function onInboxDragOver(e: DragEvent) {
  if (e.dataTransfer?.types.includes(MATERIAL_DRAG_TYPE)) {
    e.preventDefault()
    isDragOverInbox.value = true
  }
}

function onInboxDragLeave() {
  isDragOverInbox.value = false
}

async function onInboxDrop(e: DragEvent) {
  e.preventDefault()
  const materialId = e.dataTransfer?.getData(MATERIAL_DRAG_TYPE)
  if (materialId) {
    await materialStore.moveToFolder(materialId, null)
  }
  resetDragState()
}

function navClass(isActive: boolean, extraActive: boolean | null = false) {
  return [
    'flex items-center gap-2 px-3 py-2 cursor-pointer rounded-md transition-colors',
    extraActive
      ? 'ring-2 ring-primary-400 bg-primary-50 dark:bg-primary-900/20'
      : isActive
        ? 'bg-gray-200 dark:bg-gray-800'
        : 'hover:bg-gray-200 dark:hover:bg-gray-800'
  ]
}
</script>

<template>
  <aside
    class="w-64 bg-white dark:bg-gray-900 border-r border-gray-200 dark:border-gray-800 flex flex-col h-full shrink-0"
    style="-webkit-app-region: no-drag"
  >
    <div class="p-4 border-b border-gray-200 dark:border-gray-800">
      <h1 class="text-xl font-bold text-gray-800 dark:text-white flex items-center gap-2">
        <svg class="w-6 h-6 text-primary-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
          />
        </svg>
        <span>拾思库</span>
        <span
          class="px-1.5 py-0.5 text-[10px] leading-none font-semibold rounded bg-primary-50 text-primary-600 dark:bg-primary-900/40 dark:text-primary-300 border border-primary-100 dark:border-primary-800"
        >公测版</span>
      </h1>
    </div>

    <div class="p-3 space-y-2 border-b border-gray-200 dark:border-gray-800">
      <button
        type="button"
        class="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-primary-500 hover:bg-primary-600 text-white rounded-lg font-medium transition-colors"
        @click="handleCreate('text')"
      >
        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
        </svg>
        新建笔记
      </button>
      <div class="flex gap-2">
        <button
          type="button"
          class="flex-1 flex items-center justify-center px-3 py-2 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg transition-colors"
          title="上传图片"
          @click="handleCreate('image')"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
            />
          </svg>
        </button>
        <button
          type="button"
          class="flex-1 flex items-center justify-center px-3 py-2 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg transition-colors"
          title="导入语音"
          @click="handleCreate('audio')"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3"
            />
          </svg>
        </button>
        <button
          type="button"
          class="flex-1 flex items-center justify-center px-3 py-2 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg transition-colors"
          title="收藏网页"
          @click="handleCreate('web')"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9"
            />
          </svg>
        </button>
      </div>
    </div>

    <div class="flex-1 overflow-y-auto p-2">
      <div
        class="px-3 py-1.5 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider"
      >
        导航
      </div>
      <div
        :class="navClass(materialStore.activeNav === 'all', isDragOverInbox)"
        @click="selectAll"
        @dragover="onInboxDragOver"
        @dragleave="onInboxDragLeave"
        @drop="onInboxDrop"
      >
        <svg class="w-4 h-4 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z"
          />
        </svg>
        <span class="text-sm text-gray-700 dark:text-gray-300">全部素材</span>
        <span v-if="isDragOverInbox" class="text-xs text-primary-500 ml-auto">移出分类</span>
      </div>
      <div :class="navClass(materialStore.activeNav === 'favorite')" @click="selectFavorite">
        <svg class="w-4 h-4 text-yellow-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z"
          />
        </svg>
        <span class="text-sm text-gray-700 dark:text-gray-300">收藏</span>
      </div>
      <div :class="navClass(materialStore.activeNav === 'trash')" @click="selectTrash">
        <svg class="w-4 h-4 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
          />
        </svg>
        <span class="text-sm text-gray-700 dark:text-gray-300">回收站</span>
      </div>

      <div
        class="px-3 py-1.5 mt-3 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider"
      >
        分类文件夹
      </div>
      <template v-for="folder in folderStore.treeFolders" :key="folder.id">
        <FolderTreeItem
          :folder="folder"
          :selected-id="folderStore.selectedFolderId"
          :drop-target-id="dropTargetFolderId"
          :invalid-drop-id="invalidDropFolderId"
          @select="selectFolder"
          @create-child="openCreateFolder"
          @rename="openRenameFolder"
          @delete="openDeleteFolder"
          @folder-drag-start="onFolderDragStart"
          @folder-drop="onFolderDrop"
          @material-drop="onMaterialDrop"
          @folder-drag-over="onFolderDragOver"
          @folder-drag-end="resetDragState"
        />
      </template>

      <button
        type="button"
        class="w-full flex items-center justify-center gap-2 px-3 py-2 mt-2 text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 rounded-md transition-colors"
        @click="openCreateFolder()"
      >
        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
        </svg>
        <span class="text-sm">新建文件夹</span>
      </button>
    </div>

    <div class="p-3 border-t border-gray-200 dark:border-gray-800 space-y-2">
      <button
        type="button"
        class="w-full flex items-center justify-center gap-2 px-4 py-2 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg transition-colors"
        @click="settingStore.toggleTheme()"
      >
        <svg
          v-if="settingStore.theme === 'light'"
          class="w-5 h-5"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z"
          />
        </svg>
        <svg v-else class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z"
          />
        </svg>
        <span class="text-sm">{{ settingStore.theme === 'light' ? '深色模式' : '浅色模式' }}</span>
      </button>
      <button
        type="button"
        class="w-full flex items-center justify-center gap-2 px-4 py-2 text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 rounded-lg transition-colors"
        title="设置"
        @click="showSettings = true"
      >
        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
          />
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
          />
        </svg>
        <span class="text-sm">设置</span>
      </button>
    </div>

    <Teleport to="body">
      <SettingsModal v-if="showSettings" @close="showSettings = false" />
    </Teleport>

    <Teleport to="body">
      <div
        v-if="showCreateFolder"
        class="fixed inset-0 bg-black/50 flex items-center justify-center z-50"
        @click.self="showCreateFolder = false"
      >
        <div class="bg-white dark:bg-gray-800 rounded-lg p-6 w-96 shadow-xl">
          <h3 class="text-lg font-semibold text-gray-800 dark:text-white mb-4">新建文件夹</h3>
          <input
            v-model="newFolderName"
            type="text"
            class="w-full px-4 py-2 border border-gray-300 dark:border-gray-700 rounded-md bg-white dark:bg-gray-900 text-gray-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500"
            placeholder="文件夹名称"
            @keyup.enter="submitCreateFolder"
          />
          <div class="flex gap-3 mt-4">
            <button
              type="button"
              class="flex-1 px-4 py-2 border border-gray-300 dark:border-gray-700 rounded-md text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
              @click="showCreateFolder = false"
            >
              取消
            </button>
            <button
              type="button"
              class="flex-1 px-4 py-2 bg-primary-500 hover:bg-primary-600 text-white rounded-md transition-colors"
              @click="submitCreateFolder"
            >
              创建
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <Teleport to="body">
      <div
        v-if="showRenameFolder"
        class="fixed inset-0 bg-black/50 flex items-center justify-center z-50"
        @click.self="showRenameFolder = false"
      >
        <div class="bg-white dark:bg-gray-800 rounded-lg p-6 w-96 shadow-xl">
          <h3 class="text-lg font-semibold text-gray-800 dark:text-white mb-4">重命名文件夹</h3>
          <input
            v-model="renameFolderName"
            type="text"
            class="w-full px-4 py-2 border border-gray-300 dark:border-gray-700 rounded-md bg-white dark:bg-gray-900 text-gray-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500"
            @keyup.enter="submitRenameFolder"
          />
          <div class="flex gap-3 mt-4">
            <button
              type="button"
              class="flex-1 px-4 py-2 border border-gray-300 dark:border-gray-700 rounded-md"
              @click="showRenameFolder = false"
            >
              取消
            </button>
            <button
              type="button"
              class="flex-1 px-4 py-2 bg-primary-500 hover:bg-primary-600 text-white rounded-md"
              @click="submitRenameFolder"
            >
              保存
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <Teleport to="body">
      <div
        v-if="showDeleteFolder"
        class="fixed inset-0 bg-black/50 flex items-center justify-center z-50"
        @click.self="showDeleteFolder = false"
      >
        <div class="bg-white dark:bg-gray-800 rounded-lg p-6 w-96 shadow-xl">
          <h3 class="text-lg font-semibold text-gray-800 dark:text-white mb-2">删除文件夹</h3>
          <p class="text-sm text-gray-500 dark:text-gray-400 mb-4">
            文件夹内素材将变为未分类，子文件夹一并删除。此操作不可撤销。
          </p>
          <div class="flex gap-3">
            <button
              type="button"
              class="flex-1 px-4 py-2 border border-gray-300 dark:border-gray-700 rounded-md"
              @click="showDeleteFolder = false"
            >
              取消
            </button>
            <button
              type="button"
              class="flex-1 px-4 py-2 bg-red-500 hover:bg-red-600 text-white rounded-md"
              @click="confirmDeleteFolder"
            >
              删除
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <Teleport to="body">
      <div
        v-if="showWebCapture"
        class="fixed inset-0 bg-black/50 flex items-center justify-center z-50"
        @click.self="closeWebModal"
      >
        <div class="bg-white dark:bg-gray-800 rounded-lg p-6 w-[28rem] shadow-xl">
          <h3 class="text-lg font-semibold text-gray-800 dark:text-white mb-2">收藏网页</h3>
          <p class="text-sm text-gray-500 dark:text-gray-400 mb-4">
            输入网址，临时抓取标题、正文与首图，保存到本机。
          </p>
          <input
            v-model="webUrl"
            type="url"
            class="w-full px-4 py-2 border border-gray-300 dark:border-gray-700 rounded-md bg-white dark:bg-gray-900 text-gray-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500"
            placeholder="https://example.com/article"
            :disabled="webBusy"
            @keyup.enter="submitWebCapture"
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
              @click="showWebCapture = false"
            >
              取消
            </button>
            <button
              type="button"
              class="flex-1 px-4 py-2 bg-primary-500 hover:bg-primary-600 text-white rounded-md disabled:opacity-50"
              :disabled="webBusy"
              @click="submitWebCapture"
            >
              {{ webBusy ? '抓取中…' : '抓取并保存' }}
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </aside>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useSettingStore } from '../stores/setting'
import { useMaterialStore } from '../stores/material'
import { useFolderStore } from '../stores/folder'

const emit = defineEmits<{
  close: []
}>()

const settingStore = useSettingStore()
const materialStore = useMaterialStore()
const folderStore = useFolderStore()

const migrate = ref(true)
const busy = ref(false)
const message = ref('')
const error = ref('')

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

onMounted(async () => {
  await settingStore.loadSettings()
  await settingStore.refreshStorageInfo()
})

async function changePath() {
  if (busy.value) return
  error.value = ''
  message.value = ''
  busy.value = true
  try {
    const result = await window.electronAPI.openFileDialog({
      title: '选择新的数据存储目录',
      properties: ['openDirectory', 'createDirectory']
    })
    if (result.canceled || !result.filePaths?.length) return
    const newPath = result.filePaths[0]
    const confirmText = migrate.value
      ? `将把现有数据库与 files 迁移到：\n${newPath}\n\n继续？`
      : `将切换到新目录（不迁移现有数据）：\n${newPath}\n\n之后新建的数据会写到这里。继续？`
    if (!window.confirm(confirmText)) return

    await settingStore.changeStoragePath(newPath, migrate.value)
    materialStore.setSelectedMaterial(null)
    await folderStore.loadFolders()
    await materialStore.loadMaterials()
    message.value = migrate.value ? '已迁移并切换存储路径' : '已切换存储路径'
  } catch (e) {
    error.value = e instanceof Error ? e.message : '更改路径失败'
  } finally {
    busy.value = false
  }
}

async function clearCache() {
  if (busy.value) return
  error.value = ''
  message.value = ''
  if (!window.confirm('仅清理 cache/ 缓存目录，不会删除素材文件与数据库。继续？')) return
  busy.value = true
  try {
    await settingStore.clearCache()
    message.value = '缓存已清理'
  } catch (e) {
    error.value = e instanceof Error ? e.message : '清理失败'
  } finally {
    busy.value = false
  }
}

async function clearOcrCache() {
  if (busy.value) return
  error.value = ''
  message.value = ''
  if (
    !window.confirm(
      '将删除本地 OCR 语言包缓存，下次识别时会重新下载。不会删除素材。继续？'
    )
  ) {
    return
  }
  busy.value = true
  try {
    await settingStore.clearOcrCache()
    message.value = 'OCR 语言包缓存已清理'
  } catch (e) {
    error.value = e instanceof Error ? e.message : '清理失败'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div
    class="fixed inset-0 bg-black/50 flex items-center justify-center z-50"
    @click.self="emit('close')"
  >
    <div class="bg-white dark:bg-gray-800 rounded-lg p-6 w-[520px] max-h-[85vh] overflow-y-auto shadow-xl">
      <div class="flex items-center justify-between mb-5">
        <h3 class="text-lg font-semibold text-gray-800 dark:text-white">设置</h3>
        <button
          type="button"
          class="p-1 hover:bg-gray-200 dark:hover:bg-gray-700 rounded"
          @click="emit('close')"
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

      <section class="mb-6">
        <h4
          class="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-3"
        >
          外观
        </h4>
        <div class="flex gap-2">
          <button
            type="button"
            class="flex-1 px-3 py-2 rounded-lg text-sm border transition-colors"
            :class="
              settingStore.theme === 'light'
                ? 'border-primary-500 bg-primary-50 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300'
                : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300'
            "
            :disabled="busy"
            @click="settingStore.setTheme('light')"
          >
            浅色
          </button>
          <button
            type="button"
            class="flex-1 px-3 py-2 rounded-lg text-sm border transition-colors"
            :class="
              settingStore.theme === 'dark'
                ? 'border-primary-500 bg-primary-50 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300'
                : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300'
            "
            :disabled="busy"
            @click="settingStore.setTheme('dark')"
          >
            深色
          </button>
        </div>
      </section>

      <section class="mb-6">
        <h4
          class="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-3"
        >
          本地存储
        </h4>
        <p class="text-xs text-gray-500 dark:text-gray-400 mb-2 break-all">
          {{ settingStore.storagePath || '（未加载）' }}
        </p>
        <div class="grid grid-cols-2 gap-2 text-xs text-gray-500 dark:text-gray-400 mb-3">
          <div class="rounded-lg bg-gray-50 dark:bg-gray-900 px-3 py-2">
            素材文件
            <div class="text-sm text-gray-800 dark:text-gray-200 mt-0.5">
              {{ formatSize(settingStore.storageInfo.filesSize) }}
            </div>
          </div>
          <div class="rounded-lg bg-gray-50 dark:bg-gray-900 px-3 py-2">
            缓存
            <div class="text-sm text-gray-800 dark:text-gray-200 mt-0.5">
              {{ formatSize(settingStore.storageInfo.cacheSize) }}
            </div>
          </div>
        </div>
        <label class="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300 mb-3 cursor-pointer">
          <input
            v-model="migrate"
            type="checkbox"
            class="rounded border-gray-300"
            :disabled="busy"
          />
          更改路径时迁移现有数据（db + files）
        </label>
        <button
          type="button"
          class="w-full px-3 py-2 rounded-lg text-sm bg-gray-100 dark:bg-gray-900 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 disabled:opacity-40"
          :disabled="busy"
          @click="changePath"
        >
          更改存储路径…
        </button>
      </section>

      <section class="mb-4">
        <h4
          class="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-3"
        >
          清理
        </h4>
        <div class="flex flex-col gap-2">
          <button
            type="button"
            class="w-full px-3 py-2 rounded-lg text-sm border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-900 disabled:opacity-40"
            :disabled="busy"
            @click="clearCache"
          >
            清理缓存（仅 cache/）
          </button>
          <button
            type="button"
            class="w-full px-3 py-2 rounded-lg text-sm border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-900 disabled:opacity-40"
            :disabled="busy"
            @click="clearOcrCache"
          >
            清理 OCR 语言包缓存
            <span class="text-xs text-gray-400 ml-1">
              {{ formatSize(settingStore.storageInfo.ocrCacheSize) }}
            </span>
          </button>
        </div>
      </section>

      <p v-if="message" class="text-sm text-primary-600 dark:text-primary-400">{{ message }}</p>
      <p v-if="error" class="text-sm text-red-500">{{ error }}</p>

      <div class="mt-5 flex justify-end">
        <button
          type="button"
          class="px-4 py-2 rounded-lg text-sm bg-primary-500 hover:bg-primary-600 text-white"
          @click="emit('close')"
        >
          完成
        </button>
      </div>
    </div>
  </div>
</template>

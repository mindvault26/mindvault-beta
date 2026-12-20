<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import MaterialCard from './MaterialCard.vue'
import { useMaterialStore } from '../stores/material'
import { useFolderStore } from '../stores/folder'

const materialStore = useMaterialStore()
const folderStore = useFolderStore()

const materials = computed(() => materialStore.filteredMaterials)
const isTrash = computed(() => materialStore.activeNav === 'trash')

const selectedIds = ref<string[]>([])
const busy = ref(false)

const panelTitle = computed(() => {
  if (materialStore.isSearching) return materialStore.listTitle
  if (materialStore.activeNav === 'folder' && materialStore.currentFolderId !== null) {
    const folder = folderStore.getFolderById(materialStore.currentFolderId)
    return folder?.name ?? materialStore.listTitle
  }
  return materialStore.listTitle
})

const emptyTitle = computed(() => {
  if (materialStore.isSearching) return '未找到匹配素材'
  switch (materialStore.activeNav) {
    case 'trash':
      return '回收站为空'
    case 'favorite':
      return '暂无收藏素材'
    default:
      return '暂无素材'
  }
})

const emptyHint = computed(() => {
  if (materialStore.isSearching) return '已搜索标题、正文、OCR、标签与网页标题'
  if (materialStore.activeNav === 'trash') return '删除的素材会显示在这里，可恢复或永久删除'
  return '点击左侧「新建笔记」开始记录'
})

const allSelected = computed(
  () => materials.value.length > 0 && selectedIds.value.length === materials.value.length
)

watch(
  () => [materialStore.activeNav, materials.value.map((m) => m.id).join(',')],
  () => {
    const visible = new Set(materials.value.map((m) => m.id))
    selectedIds.value = selectedIds.value.filter((id) => visible.has(id))
    if (!isTrash.value) selectedIds.value = []
  }
)

function toggleSelect(id: string) {
  if (selectedIds.value.includes(id)) {
    selectedIds.value = selectedIds.value.filter((x) => x !== id)
  } else {
    selectedIds.value = [...selectedIds.value, id]
  }
}

function toggleSelectAll() {
  if (allSelected.value) {
    selectedIds.value = []
  } else {
    selectedIds.value = materials.value.map((m) => m.id)
  }
}

async function restoreSelected() {
  if (!selectedIds.value.length || busy.value) return
  busy.value = true
  try {
    const ids = [...selectedIds.value]
    await materialStore.restoreMaterials(ids)
    selectedIds.value = []
  } finally {
    busy.value = false
  }
}

async function deleteSelected() {
  if (!selectedIds.value.length || busy.value) return
  if (
    !window.confirm(
      `确定永久删除选中的 ${selectedIds.value.length} 条素材？此操作不可恢复，本地文件将一并删除。`
    )
  ) {
    return
  }
  busy.value = true
  try {
    const ids = [...selectedIds.value]
    await materialStore.hardDeleteMaterials(ids)
    selectedIds.value = []
  } finally {
    busy.value = false
  }
}

async function emptyTrash() {
  if (!materials.value.length || busy.value) return
  if (
    !window.confirm(
      `确定清空回收站（${materials.value.length} 条）？此操作不可恢复，本地文件将一并删除。`
    )
  ) {
    return
  }
  busy.value = true
  try {
    await materialStore.emptyTrash()
    selectedIds.value = []
    materialStore.setSelectedMaterial(null)
  } finally {
    busy.value = false
  }
}

async function exportAll() {
  if (isTrash.value || !materials.value.length || busy.value) return
  const ids = materials.value.map((m) => m.id)
  if (
    window.confirm(`将导出当前列表共 ${ids.length} 条素材，每条一个子文件夹。是否继续？`)
  ) {
    busy.value = true
    try {
      const result = await materialStore.exportMaterials(ids)
      if (!result) return
      const okCount = result.exported.length
      const failCount = result.failed.length
      if (failCount) {
        window.alert(`导出完成：成功 ${okCount}，失败 ${failCount}`)
      } else {
        window.alert(`已成功导出 ${okCount} 条素材`)
      }
    } catch (e) {
      window.alert(e instanceof Error ? e.message : '导出失败')
    } finally {
      busy.value = false
    }
  }
}
</script>

<template>
  <div class="flex flex-col h-full overflow-hidden bg-gray-50 dark:bg-gray-900/40">
    <div
      class="shrink-0 flex items-center justify-between px-6 py-4 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900"
    >
      <div class="flex items-center gap-4 min-w-0">
        <h2 class="text-xl font-semibold text-gray-800 dark:text-white truncate">{{ panelTitle }}</h2>
        <span class="text-sm text-gray-500 dark:text-gray-400 shrink-0">{{ materials.length }} 条</span>
      </div>

      <div class="flex items-center gap-2 shrink-0">
        <div class="relative">
          <svg
            class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
            />
          </svg>
          <input
            v-model="materialStore.searchQuery"
            type="text"
            class="pl-10 pr-8 py-2 border border-gray-300 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-900 text-gray-800 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 w-72"
            :placeholder="isTrash ? '在回收站中搜索…' : '搜索标题、正文、OCR、标签、网页…'"
          />
          <button
            v-if="materialStore.isSearching"
            type="button"
            class="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
            title="清除搜索"
            @click="materialStore.clearSearch()"
          >
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>

        <button
          v-if="!isTrash && materials.length > 0"
          type="button"
          class="px-3 py-2 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-lg text-gray-600 dark:text-gray-300 text-sm transition-colors disabled:opacity-40"
          :disabled="busy"
          title="批量导出当前列表"
          @click="exportAll"
        >
          导出
        </button>

        <button
          type="button"
          class="flex items-center gap-1.5 px-3 py-2 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-lg text-gray-600 dark:text-gray-300 transition-colors"
          :title="materialStore.viewMode === 'grid' ? '切换为列表' : '切换为网格'"
          @click="materialStore.toggleViewMode()"
        >
          <svg
            v-if="materialStore.viewMode === 'grid'"
            class="w-4 h-4"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M4 6h16M4 12h16M4 18h16"
            />
          </svg>
          <svg v-else class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z"
            />
          </svg>
        </button>
      </div>
    </div>

    <div
      v-if="isTrash && materials.length > 0"
      class="shrink-0 flex flex-wrap items-center gap-2 px-6 py-2 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900"
    >
      <label class="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300 cursor-pointer">
        <input
          type="checkbox"
          class="rounded border-gray-300"
          :checked="allSelected"
          @change="toggleSelectAll"
        />
        全选
      </label>
      <span v-if="selectedIds.length" class="text-xs text-gray-400">已选 {{ selectedIds.length }}</span>
      <div class="flex-1"></div>
      <button
        type="button"
        class="px-3 py-1.5 text-sm rounded-lg bg-primary-500 hover:bg-primary-600 text-white disabled:opacity-40"
        :disabled="busy || !selectedIds.length"
        @click="restoreSelected"
      >
        恢复选中
      </button>
      <button
        type="button"
        class="px-3 py-1.5 text-sm rounded-lg bg-red-500 hover:bg-red-600 text-white disabled:opacity-40"
        :disabled="busy || !selectedIds.length"
        @click="deleteSelected"
      >
        永久删除选中
      </button>
      <button
        type="button"
        class="px-3 py-1.5 text-sm rounded-lg border border-red-300 dark:border-red-800 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-40"
        :disabled="busy"
        @click="emptyTrash"
      >
        清空回收站
      </button>
    </div>

    <div class="flex-1 overflow-y-auto p-6">
      <div
        v-if="materials.length > 0"
        :class="
          materialStore.viewMode === 'grid'
            ? 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4'
            : 'flex flex-col gap-2'
        "
      >
        <MaterialCard
          v-for="item in materials"
          :key="item.id"
          :material="item"
          :compact="materialStore.viewMode === 'list'"
          :draggable="!isTrash"
          :selectable="isTrash"
          :selected="selectedIds.includes(item.id)"
          :show-deleted-at="isTrash"
          @select="materialStore.setSelectedMaterial"
          @toggle-select="toggleSelect"
        />
      </div>

      <div
        v-else
        class="flex flex-col items-center justify-center h-full min-h-[16rem] text-gray-500 dark:text-gray-400"
      >
        <svg
          class="w-16 h-16 mb-4 opacity-50"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
          />
        </svg>
        <p class="text-lg font-medium">{{ emptyTitle }}</p>
        <p class="text-sm mt-1">{{ emptyHint }}</p>
      </div>
    </div>
  </div>
</template>

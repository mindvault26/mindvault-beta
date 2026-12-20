<script setup lang="ts">
import { computed } from 'vue'
import type { Folder } from '../types'

const MATERIAL_DRAG_TYPE = 'application/x-mindvault-material'
const FOLDER_DRAG_TYPE = 'application/x-mindvault-folder'

const props = defineProps<{
  folder: Folder
  depth?: number
  selectedId: number | null
  dropTargetId: number | null
  invalidDropId: number | null
}>()

const emit = defineEmits<{
  select: [id: number]
  createChild: [id: number]
  rename: [id: number]
  delete: [id: number]
  folderDragStart: [id: number]
  folderDrop: [id: number]
  materialDrop: [materialId: string, folderId: number]
  folderDragOver: [id: number]
  folderDragEnd: []
}>()

function onDragStart(e: DragEvent) {
  e.dataTransfer?.setData(FOLDER_DRAG_TYPE, String(props.folder.id))
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
  emit('folderDragStart', props.folder.id)
}

function onDragOver(e: DragEvent) {
  e.preventDefault()
  const types = e.dataTransfer?.types ?? []
  if (types.includes(MATERIAL_DRAG_TYPE) || types.includes(FOLDER_DRAG_TYPE)) {
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
  }
}

function onDragEnter() {
  emit('folderDragOver', props.folder.id)
}

function onDragEnd() {
  emit('folderDragEnd')
}

function onDrop(e: DragEvent) {
  e.preventDefault()
  e.stopPropagation()
  const materialId = e.dataTransfer?.getData(MATERIAL_DRAG_TYPE)
  if (materialId) {
    emit('materialDrop', materialId, props.folder.id)
    return
  }
  emit('folderDrop', props.folder.id)
}

const itemClass = computed(() => {
  const base =
    'flex items-center gap-2 px-3 py-2 cursor-pointer rounded-md transition-colors group'
  if (props.invalidDropId === props.folder.id) {
    return `${base} ring-2 ring-red-300 dark:ring-red-700 bg-red-50 dark:bg-red-900/20`
  }
  if (props.dropTargetId === props.folder.id) {
    return `${base} ring-2 ring-primary-400 bg-primary-50 dark:bg-primary-900/20`
  }
  if (props.selectedId === props.folder.id) {
    return `${base} bg-gray-200 dark:bg-gray-800`
  }
  return `${base} hover:bg-gray-200 dark:hover:bg-gray-800`
})
</script>

<template>
  <div>
    <div
      :class="itemClass"
      :style="{ paddingLeft: `${(depth ?? 0) * 16 + 12}px` }"
      draggable="true"
      @dragstart="onDragStart"
      @dragenter="onDragEnter"
      @dragend="onDragEnd"
      @dragover="onDragOver"
      @drop="onDrop"
      @click="emit('select', folder.id)"
    >
      <svg class="w-4 h-4 text-gray-500 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path
          stroke-linecap="round"
          stroke-linejoin="round"
          stroke-width="2"
          d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z"
        />
      </svg>
      <span class="text-sm text-gray-700 dark:text-gray-300 flex-1 truncate">{{ folder.name }}</span>
      <div class="flex items-center opacity-0 group-hover:opacity-100 transition-opacity">
        <button
          type="button"
          class="p-0.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
          title="重命名"
          @click.stop="emit('rename', folder.id)"
        >
          <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
            />
          </svg>
        </button>
        <button
          type="button"
          class="p-0.5 text-gray-400 hover:text-red-500"
          title="删除文件夹"
          @click.stop="emit('delete', folder.id)"
        >
          <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
            />
          </svg>
        </button>
        <button
          type="button"
          class="p-0.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
          title="新建子文件夹"
          @click.stop="emit('createChild', folder.id)"
        >
          <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M12 4v16m8-8H4"
            />
          </svg>
        </button>
      </div>
    </div>

    <template v-for="child in folder.children" :key="child.id">
      <FolderTreeItem
        :folder="child"
        :depth="(depth ?? 0) + 1"
        :selected-id="selectedId"
        :drop-target-id="dropTargetId"
        :invalid-drop-id="invalidDropId"
        @select="emit('select', $event)"
        @create-child="emit('createChild', $event)"
        @rename="emit('rename', $event)"
        @delete="emit('delete', $event)"
        @folder-drag-start="emit('folderDragStart', $event)"
        @folder-drop="emit('folderDrop', $event)"
        @material-drop="(materialId, folderId) => emit('materialDrop', materialId, folderId)"
        @folder-drag-over="emit('folderDragOver', $event)"
        @folder-drag-end="emit('folderDragEnd')"
      />
    </template>
  </div>
</template>

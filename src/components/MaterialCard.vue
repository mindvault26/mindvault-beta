<script setup lang="ts">
import { ref, watch } from 'vue'
import type { Material, MaterialType } from '../types'
import { resolveLocalFileUrl } from '../utils/fileUrl'
import { buildCardSummary, getTypeBadgeClass, getTypeLabel } from '../utils/materialType'

const MATERIAL_DRAG_TYPE = 'application/x-mindvault-material'

const props = withDefaults(
  defineProps<{
    material: Material
    compact?: boolean
    draggable?: boolean
    selectable?: boolean
    selected?: boolean
    showDeletedAt?: boolean
  }>(),
  {
    draggable: true
  }
)

const emit = defineEmits<{
  select: [id: string]
  toggleSelect: [id: string]
}>()

const coverUrl = ref<string | null>(null)
let coverRequestSeq = 0

watch(
  () => props.material.cover_path,
  async (coverPath) => {
    const seq = ++coverRequestSeq
    if (!coverPath) {
      coverUrl.value = null
      return
    }
    try {
      const url = await resolveLocalFileUrl(coverPath)
      if (seq === coverRequestSeq) coverUrl.value = url
    } catch {
      if (seq === coverRequestSeq) coverUrl.value = null
    }
  },
  { immediate: true }
)

function formatRelativeTime(value: string) {
  const date = new Date(value)
  const diff = Date.now() - date.getTime()
  if (diff < 60000) return '刚刚'
  if (diff < 3600000) return `${Math.floor(diff / 60000)}分钟前`
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}小时前`
  if (diff < 604800000) return `${Math.floor(diff / 86400000)}天前`
  return date.toLocaleDateString('zh-CN')
}

function typeIconPath(type: MaterialType | string) {
  switch (type) {
    case 'mixed':
      return 'M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z'
    case 'text':
      return 'M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253'
    case 'image':
      return 'M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z'
    case 'audio':
      return 'M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3'
    case 'web':
      return 'M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9'
    default:
      return 'M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253'
  }
}

function typeIconColor(type: MaterialType | string) {
  switch (type) {
    case 'mixed':
      return 'text-gray-600'
    case 'text':
      return 'text-blue-500'
    case 'image':
      return 'text-green-500'
    case 'audio':
      return 'text-purple-500'
    case 'web':
      return 'text-orange-500'
    default:
      return 'text-gray-500'
  }
}

function summaryText(content: string | null) {
  return buildCardSummary({ ...props.material, content })
}

function onDragStart(e: DragEvent) {
  e.dataTransfer?.setData(MATERIAL_DRAG_TYPE, props.material.id)
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
}

function onSelect() {
  emit('select', props.material.id)
}

function onToggleSelect(e: Event) {
  e.stopPropagation()
  emit('toggleSelect', props.material.id)
}
</script>

<template>
  <div
    class="bg-white dark:bg-gray-800 rounded-xl shadow-sm hover:shadow-md cursor-pointer transition-all border border-gray-100 dark:border-gray-700"
    :class="[
      compact ? 'p-3' : 'p-4',
      selected ? 'ring-2 ring-primary-500 border-primary-300 dark:border-primary-700' : ''
    ]"
    :draggable="draggable"
    @dragstart="onDragStart"
    @click="onSelect"
  >
    <div class="flex items-start gap-3">
      <input
        v-if="selectable"
        type="checkbox"
        class="mt-1 rounded border-gray-300 shrink-0"
        :checked="selected"
        @click="onToggleSelect"
      />

      <div
        v-if="coverUrl"
        class="w-16 h-16 rounded-lg overflow-hidden bg-gray-100 dark:bg-gray-700 shrink-0"
      >
        <img
          :src="coverUrl"
          :alt="material.title || '图片'"
          class="w-full h-full object-cover"
        />
      </div>
      <div
        v-else
        class="w-10 h-10 rounded-lg flex items-center justify-center bg-gray-100 dark:bg-gray-700 shrink-0"
        :class="typeIconColor(material.type)"
      >
        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            :d="typeIconPath(material.type)"
          />
        </svg>
      </div>

      <div class="flex-1 min-w-0">
        <div class="flex items-center gap-2 min-w-0">
          <h3 class="font-medium text-gray-800 dark:text-white truncate flex-1">
            {{ material.title || '未命名素材' }}
          </h3>
          <span
            class="text-[10px] px-1.5 py-0.5 rounded shrink-0"
            :class="getTypeBadgeClass(material.type)"
          >
            {{ getTypeLabel(material.type) }}
          </span>
        </div>

        <p
          v-if="!compact"
          class="text-sm text-gray-500 dark:text-gray-400 mt-1 line-clamp-2"
        >
          {{ summaryText(material.content) }}
        </p>

        <div class="flex items-center gap-2 mt-2">
          <span class="text-xs text-gray-400">
            {{
              showDeletedAt && material.deleted_at
                ? `删除于 ${formatRelativeTime(material.deleted_at)}`
                : formatRelativeTime(material.created_at)
            }}
          </span>
          <svg
            v-if="material.is_favorite === 1"
            class="w-3.5 h-3.5 text-yellow-500 fill-current"
            viewBox="0 0 24 24"
          >
            <path
              d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
            />
          </svg>
        </div>
      </div>
    </div>
  </div>
</template>

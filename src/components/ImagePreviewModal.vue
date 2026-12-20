<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = defineProps<{
  images: { name: string; url: string }[]
  startIndex?: number
}>()

const emit = defineEmits<{
  close: []
}>()

const currentIndex = ref(props.startIndex ?? 0)

watch(
  () => props.startIndex,
  (value) => {
    if (value !== undefined) currentIndex.value = value
  }
)

const current = computed(() => props.images[currentIndex.value] ?? null)

const currentUrl = computed(() => current.value?.url ?? '')

function prev() {
  if (currentIndex.value > 0) currentIndex.value -= 1
}

function next() {
  if (currentIndex.value < props.images.length - 1) currentIndex.value += 1
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') emit('close')
  if (e.key === 'ArrowLeft') prev()
  if (e.key === 'ArrowRight') next()
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <div
    class="fixed inset-0 bg-black/80 flex flex-col z-[60]"
    @click.self="emit('close')"
  >
    <div class="flex items-center justify-between px-4 py-3 text-white shrink-0">
      <span class="text-sm truncate">
        {{ current?.name || '' }}
        <span v-if="images.length > 1" class="text-white/60">
          ({{ currentIndex + 1 }} / {{ images.length }})
        </span>
      </span>
      <button
        type="button"
        class="p-2 hover:bg-white/10 rounded"
        @click="emit('close')"
      >
        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            d="M6 18L18 6M6 6l12 12"
          />
        </svg>
      </button>
    </div>

    <div class="flex-1 flex items-center justify-center min-h-0 px-4 pb-4 relative">
      <button
        v-if="images.length > 1 && currentIndex > 0"
        type="button"
        class="absolute left-4 p-2 text-white/80 hover:text-white hover:bg-white/10 rounded-full"
        @click="prev"
      >
        <svg class="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            d="M15 19l-7-7 7-7"
          />
        </svg>
      </button>

      <img
        v-if="current"
        :src="currentUrl"
        :alt="current.name"
        class="max-w-full max-h-full object-contain select-none"
        @click.stop
      />

      <button
        v-if="images.length > 1 && currentIndex < images.length - 1"
        type="button"
        class="absolute right-4 p-2 text-white/80 hover:text-white hover:bg-white/10 rounded-full"
        @click="next"
      >
        <svg class="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            d="M9 5l7 7-7 7"
          />
        </svg>
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'

const props = defineProps<{
  fileId: number
  name: string
  src: string
  active: boolean
  readonly?: boolean
}>()

const emit = defineEmits<{
  play: [fileId: number]
}>()

const audioRef = ref<HTMLAudioElement | null>(null)
const playing = ref(false)
const currentTime = ref(0)
const duration = ref(0)

const progress = computed(() => (duration.value ? (currentTime.value / duration.value) * 100 : 0))
const timeLabel = computed(() => `${formatTime(currentTime.value)} / ${formatTime(duration.value)}`)

function formatTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const mins = Math.floor(seconds / 60)
  const secs = Math.floor(seconds % 60)
  return `${mins}:${secs.toString().padStart(2, '0')}`
}

function onLoadedMetadata() {
  if (audioRef.value) duration.value = audioRef.value.duration
}

function onTimeUpdate() {
  if (audioRef.value) currentTime.value = audioRef.value.currentTime
}

function onPlay() {
  playing.value = true
  emit('play', props.fileId)
}

function onPause() {
  playing.value = false
}

function onEnded() {
  playing.value = false
  currentTime.value = 0
}

function togglePlay() {
  if (props.readonly || !audioRef.value) return
  if (audioRef.value.paused) {
    emit('play', props.fileId)
    void audioRef.value.play()
  } else {
    audioRef.value.pause()
  }
}

function onSeek(e: Event) {
  if (props.readonly || !audioRef.value || !duration.value) return
  const value = Number((e.target as HTMLInputElement).value)
  audioRef.value.currentTime = (value / 100) * duration.value
}

watch(
  () => props.active,
  (active) => {
    if (!active && audioRef.value && !audioRef.value.paused) {
      audioRef.value.pause()
    }
  }
)

watch(
  () => props.src,
  () => {
    currentTime.value = 0
    duration.value = 0
    playing.value = false
  }
)
</script>

<template>
  <div class="p-3 bg-gray-50 dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700">
    <div class="flex items-center gap-2 mb-2 min-w-0">
      <svg
        class="w-4 h-4 text-purple-500 shrink-0"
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
      <span class="text-sm text-gray-700 dark:text-gray-300 truncate flex-1">{{ name }}</span>
    </div>

    <audio
      ref="audioRef"
      :src="src"
      preload="metadata"
      @loadedmetadata="onLoadedMetadata"
      @timeupdate="onTimeUpdate"
      @play="onPlay"
      @pause="onPause"
      @ended="onEnded"
    ></audio>

    <div class="flex items-center gap-2">
      <button
        type="button"
        class="w-8 h-8 flex items-center justify-center rounded-full bg-primary-500 hover:bg-primary-600 text-white shrink-0 disabled:opacity-50"
        :disabled="readonly"
        @click="togglePlay"
      >
        <svg v-if="playing" class="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
          <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" />
        </svg>
        <svg v-else class="w-4 h-4 ml-0.5" fill="currentColor" viewBox="0 0 24 24">
          <path d="M8 5v14l11-7z" />
        </svg>
      </button>
      <input
        type="range"
        min="0"
        max="100"
        step="0.1"
        class="flex-1 h-1 accent-primary-500"
        :value="progress"
        :disabled="readonly || !duration"
        @input="onSeek"
      />
      <span class="text-xs text-gray-400 shrink-0 w-20 text-right">{{ timeLabel }}</span>
    </div>
  </div>
</template>

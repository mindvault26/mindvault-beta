<script setup lang="ts">
function minimize() {
  window.electronAPI.windowMinimize()
}

function maximize() {
  window.electronAPI.windowMaximize()
}

function close() {
  window.electronAPI.windowClose()
}
</script>

<template>
  <header
    class="h-9 flex items-center justify-between px-3 bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800 select-none shrink-0"
    style="-webkit-app-region: drag"
  >
    <div class="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300" style="-webkit-app-region: drag">
      <span class="font-medium text-gray-800 dark:text-white">MindVault</span>
      <span class="text-gray-400">拾思库</span>
      <span
        class="px-1.5 py-0.5 text-[10px] leading-none font-semibold rounded bg-primary-50 text-primary-600 dark:bg-primary-900/40 dark:text-primary-300 border border-primary-100 dark:border-primary-800"
      >公测版</span>
    </div>

    <div class="flex items-center" style="-webkit-app-region: no-drag">
      <button
        type="button"
        class="w-10 h-9 flex items-center justify-center text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"
        title="最小化"
        @click="minimize"
      >
        <svg class="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24">
          <rect x="5" y="11" width="14" height="2" />
        </svg>
      </button>
      <button
        type="button"
        class="w-10 h-9 flex items-center justify-center text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"
        title="最大化"
        @click="maximize"
      >
        <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <rect x="5" y="5" width="14" height="14" stroke-width="2" />
        </svg>
      </button>
      <button
        type="button"
        class="w-10 h-9 flex items-center justify-center text-gray-500 hover:bg-red-500 hover:text-white"
        title="关闭"
        @click="close"
      >
        <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>
  </header>
</template>

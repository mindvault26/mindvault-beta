<script setup lang="ts">
import { computed, onMounted } from 'vue'
import TitleBar from './components/TitleBar.vue'
import Sidebar from './components/Sidebar.vue'
import MaterialList from './components/MaterialList.vue'
import Editor from './components/Editor.vue'
import { useSettingStore } from './stores/setting'
import { useMaterialStore } from './stores/material'

const settingStore = useSettingStore()
const materialStore = useMaterialStore()

const hasSelection = computed(() => materialStore.selectedMaterialId !== null)

onMounted(() => {
  void settingStore.loadSettings()
})
</script>

<template>
  <div
    class="h-screen w-screen flex flex-col overflow-hidden"
    :class="settingStore.theme === 'dark' ? 'dark bg-gray-900' : 'bg-gray-50'"
  >
    <TitleBar />

    <div class="flex flex-1 min-h-0 overflow-hidden">
      <Sidebar />

      <main
        class="flex-1 flex flex-col min-w-0 overflow-hidden"
        style="-webkit-app-region: no-drag"
      >
        <MaterialList
          :class="hasSelection ? 'flex-[2] min-h-0' : 'flex-1 min-h-0'"
        />
        <Editor
          v-if="hasSelection"
          class="flex-[3] min-h-0 shrink-0"
        />
      </main>
    </div>
  </div>
</template>

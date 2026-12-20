import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { StorageInfo } from '../types'

export const useSettingStore = defineStore('setting', () => {
  const theme = ref<'light' | 'dark'>('light')
  const storagePath = ref('')
  const storageInfo = ref<StorageInfo>({
    storagePath: '',
    filesSize: 0,
    cacheSize: 0,
    ocrCacheSize: 0,
    dbPath: ''
  })

  function applyThemeClass(value: 'light' | 'dark') {
    if (value === 'dark') {
      document.documentElement.classList.add('dark')
    } else {
      document.documentElement.classList.remove('dark')
    }
  }

  async function loadSettings() {
    const settings = await window.electronAPI.getSettings()
    if (settings) {
      theme.value = (settings.theme as 'light' | 'dark') || 'light'
      storagePath.value = settings.storage_path
      applyThemeClass(theme.value)
    }
    await refreshStorageInfo()
  }

  async function refreshStorageInfo() {
    try {
      const info = await window.electronAPI.getStorageInfo()
      storageInfo.value = info
      if (info.storagePath) {
        storagePath.value = info.storagePath
      }
    } catch {
      /* ignore when IPC not ready */
    }
  }

  async function setTheme(newTheme: 'light' | 'dark') {
    theme.value = newTheme
    await window.electronAPI.setTheme(newTheme)
    applyThemeClass(newTheme)
  }

  async function setStoragePath(newPath: string) {
    storagePath.value = newPath
    await window.electronAPI.setStoragePath(newPath)
  }

  async function changeStoragePath(newPath: string, migrate: boolean) {
    const result = await window.electronAPI.changeStoragePath(newPath, migrate)
    storagePath.value = result.storagePath
    await refreshStorageInfo()
    return result
  }

  async function clearCache() {
    const info = await window.electronAPI.clearCache()
    storageInfo.value = info
    return info
  }

  async function clearOcrCache() {
    const info = await window.electronAPI.clearOcrCache()
    storageInfo.value = info
    return info
  }

  function toggleTheme() {
    void setTheme(theme.value === 'light' ? 'dark' : 'light')
  }

  return {
    theme,
    storagePath,
    storageInfo,
    loadSettings,
    refreshStorageInfo,
    setTheme,
    setStoragePath,
    changeStoragePath,
    clearCache,
    clearOcrCache,
    toggleTheme
  }
})

import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { Folder } from '../types'

function sortFolderTree(nodes: Folder[]): Folder[] {
  return nodes
    .slice()
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((node) => ({
      ...node,
      children: node.children?.length ? sortFolderTree(node.children) : []
    }))
}

export const useFolderStore = defineStore('folder', () => {
  const folders = ref<Folder[]>([])
  const selectedFolderId = ref<number | null>(null)

  const treeFolders = computed(() => {
    const folderMap = new Map<number, Folder>()
    const rootFolders: Folder[] = []

    folders.value.forEach((folder) => {
      folderMap.set(folder.id, { ...folder, children: [] })
    })

    folders.value.forEach((folder) => {
      const item = folderMap.get(folder.id)!
      if (folder.parent_id === null) {
        rootFolders.push(item)
      } else {
        const parent = folderMap.get(folder.parent_id)
        if (parent) {
          parent.children = parent.children || []
          parent.children.push(item)
        }
      }
    })

    return sortFolderTree(rootFolders)
  })

  function getFolderById(id: number): Folder | undefined {
    return folders.value.find((f) => f.id === id)
  }

  function getDescendantIds(folderId: number): number[] {
    const ids: number[] = []
    const walk = (parentId: number) => {
      folders.value
        .filter((f) => f.parent_id === parentId)
        .forEach((f) => {
          ids.push(f.id)
          walk(f.id)
        })
    }
    walk(folderId)
    return ids
  }

  /** Prevent moving a folder into itself or its descendants. */
  function canMoveFolder(folderId: number, newParentId: number | null): boolean {
    if (newParentId === null) return true
    if (folderId === newParentId) return false
    return !getDescendantIds(folderId).includes(newParentId)
  }

  async function loadFolders() {
    folders.value = await window.electronAPI.listFolders()
  }

  async function createFolder(name: string, parentId: number | null = null) {
    const id = await window.electronAPI.createFolder({ name, parentId })
    await loadFolders()
    return id
  }

  async function updateFolder(id: number, name: string) {
    const trimmed = name.trim()
    if (!trimmed) return false
    await window.electronAPI.updateFolder({ id, name: trimmed })
    await loadFolders()
    return true
  }

  async function deleteFolder(id: number) {
    await window.electronAPI.deleteFolder(id)
    await loadFolders()

    if (selectedFolderId.value === id) {
      selectedFolderId.value = null
    }
    return true
  }

  async function moveFolder(folderId: number, newParentId: number | null) {
    if (!canMoveFolder(folderId, newParentId)) {
      return false
    }

    await window.electronAPI.moveFolder({ folderId, newParentId })
    await loadFolders()
    return true
  }

  function setSelectedFolder(id: number | null) {
    selectedFolderId.value = id
  }

  return {
    folders,
    selectedFolderId,
    treeFolders,
    loadFolders,
    createFolder,
    updateFolder,
    deleteFolder,
    moveFolder,
    canMoveFolder,
    getFolderById,
    setSelectedFolder
  }
})

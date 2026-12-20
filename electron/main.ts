import { app, BrowserWindow, dialog, ipcMain, net, protocol, shell } from 'electron'
import path from 'path'
import fs from 'fs'
import { pathToFileURL } from 'url'
import { closeDatabase, initDatabaseFromSettings } from './database'
import { registerDataApi } from './dataApi'
import {
  handleFileDelete,
  handleFileImportPaths,
  handleFileUpload,
  initStorage,
  resolveStoredFile
} from './fileManager'
import { destroyOCR, handleOCR } from './ocr'
import { handleWebCapture } from './webScraper'
import { handleExportMaterials } from './export'
import {
  handleChangeStoragePath,
  handleClearCache,
  handleClearOcrCache,
  handleGetStorageInfo
} from './settings'

// 公测版使用独立数据目录，避免与本机已安装的正式版共用同一份用户数据；
// 仍可通过环境变量覆盖（测试或多实例场景）。
const publicBetaDataDir = path.join(app.getPath('appData'), 'mindvault-public-beta')
app.setPath(
  'userData',
  process.env.MINDVAULT_USER_DATA_DIR
    ? path.resolve(process.env.MINDVAULT_USER_DATA_DIR)
    : publicBetaDataDir
)

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'mindvault',
    privileges: {
      secure: true,
      standard: true,
      supportFetchAPI: true,
      corsEnabled: true
    }
  }
])

let mainWindow: BrowserWindow | null = null

const createWindow = () => {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    frame: false,
    titleBarStyle: 'hidden',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL)
    // 勿默认弹出 DevTools：分离窗口会抢焦点，导致文件对话框看似“没反应”
  } else {
    mainWindow.loadFile(path.join(__dirname, '../index.html'))
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      void shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  mainWindow.webContents.on('will-navigate', (event, url) => {
    const devUrl = process.env.VITE_DEV_SERVER_URL
    if (devUrl && url.startsWith(devUrl)) return
    event.preventDefault()
    if (/^https?:\/\//i.test(url)) {
      void shell.openExternal(url)
    }
  })

  mainWindow.webContents.on('console-message', (_e, level, message) => {
    if (process.env.VITE_DEV_SERVER_URL) {
      console.log(`[renderer:${level}]`, message)
    }
  })

  mainWindow.webContents.on('did-finish-load', async () => {
    if (!process.env.VITE_DEV_SERVER_URL) return
    try {
      const hasApi = await mainWindow!.webContents.executeJavaScript(
        'typeof window.electronAPI'
      )
      console.log('[diag] electronAPI typeof =', hasApi)
    } catch (err) {
      console.error('[diag] failed', err)
    }
  })

  mainWindow.webContents.on('before-input-event', (_event, input) => {
    // 仅开发模式允许 F12 打开开发者工具
    if (!process.env.VITE_DEV_SERVER_URL) return
    if (input.type === 'keyDown' && input.key === 'F12') {
      mainWindow?.webContents.toggleDevTools()
    }
  })
}

app.whenReady().then(() => {
  protocol.handle('mindvault', async (request) => {
    try {
      const prefix = 'mindvault://file/'
      if (!request.url.startsWith(prefix)) {
        return new Response('Bad Request', { status: 400 })
      }
      let relativePath: string
      try {
        relativePath = decodeURIComponent(request.url.slice(prefix.length))
      } catch {
        return new Response('Bad Request', { status: 400 })
      }
      const absolute = resolveStoredFile(relativePath)
      let stat: fs.Stats
      try {
        stat = fs.lstatSync(absolute)
      } catch {
        return new Response('Not Found', { status: 404 })
      }
      if (!stat.isFile()) {
        return new Response('Not Found', { status: 404 })
      }
      return net.fetch(pathToFileURL(absolute).href)
    } catch {
      return new Response('Forbidden', { status: 403 })
    }
  })

  registerDataApi()
  const storageRoot = initDatabaseFromSettings()
  initStorage(storageRoot)
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => {
  void destroyOCR()
  closeDatabase()
})

ipcMain.handle('file:upload', handleFileUpload)
ipcMain.handle('file:delete', handleFileDelete)
ipcMain.handle('file:importPaths', handleFileImportPaths)

ipcMain.handle('file:getLocalUrl', async (_event, relativePath: string) => {
  resolveStoredFile(relativePath)
  return `mindvault://file/${encodeURIComponent(relativePath.replace(/\\/g, '/'))}`
})

ipcMain.handle('ocr:recognize', handleOCR)
ipcMain.handle('web:capture', handleWebCapture)

ipcMain.handle('shell:openExternal', async (_event, url: string) => {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) {
    throw new Error('仅允许打开 http/https 链接')
  }
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('仅允许打开 http/https 链接')
    }
  } catch {
    throw new Error('无效的链接地址')
  }
  await shell.openExternal(url)
})

ipcMain.handle('dialog:openFile', async (_event, options: Electron.OpenDialogOptions) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
    return dialog.showOpenDialog(mainWindow, options)
  }
  return dialog.showOpenDialog(options)
})

ipcMain.handle('dialog:saveFile', async (_event, options: Electron.SaveDialogOptions) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
    return dialog.showSaveDialog(mainWindow, options)
  }
  return dialog.showSaveDialog(options)
})

ipcMain.handle('export:materials', handleExportMaterials)
ipcMain.handle('settings:getStorageInfo', handleGetStorageInfo)
ipcMain.handle('settings:clearCache', handleClearCache)
ipcMain.handle('settings:clearOcrCache', handleClearOcrCache)
ipcMain.handle('settings:changeStoragePath', handleChangeStoragePath)

ipcMain.handle('window:minimize', () => {
  mainWindow?.minimize()
})

ipcMain.handle('window:maximize', () => {
  if (mainWindow?.isMaximized()) {
    mainWindow.unmaximize()
  } else {
    mainWindow?.maximize()
  }
})

ipcMain.handle('window:close', () => {
  mainWindow?.close()
})


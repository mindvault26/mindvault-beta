import { createWorker, PSM, type Worker } from 'tesseract.js'
import { app } from 'electron'
import fs from 'fs'
import path from 'path'
import { getFilesDir, resolveStoredFile } from '../fileManager'

let worker: Worker | null = null
let initPromise: Promise<void> | null = null

const assertReadableImagePath = (imagePath: string) => {
  if (!imagePath || typeof imagePath !== 'string') {
    throw new Error('无效的图片路径')
  }
  const absolutePath = path.normalize(resolveStoredFile(imagePath))
  const imagesRoot = path.normalize(path.join(getFilesDir(), 'images'))
  const relative = path.relative(imagesRoot, absolutePath)
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error('OCR 仅允许识别专属 images 目录内的图片')
  }
  if (!fs.existsSync(absolutePath) || !fs.lstatSync(absolutePath).isFile()) {
    throw new Error('图片文件不存在')
  }
  return absolutePath
}

export const initOCR = async () => {
  if (worker) return
  if (initPromise) {
    await initPromise
    return
  }

  initPromise = (async () => {
    const cachePath = path.join(app.getPath('userData'), 'tesseract')
    worker = await createWorker('chi_sim', 1, {
      logger: (m) => {
        if (m.status === 'recognizing text') {
          console.log('[OCR]', Math.round((m.progress || 0) * 100) + '%')
        }
      },
      cachePath,
      gzip: true
    })
    await worker.setParameters({
      tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
      preserve_interword_spaces: '1'
    })
  })()

  try {
    await initPromise
  } finally {
    initPromise = null
  }
}

export const handleOCR = async (_event: Electron.IpcMainInvokeEvent, imagePath: string) => {
  const absolutePath = assertReadableImagePath(imagePath)
  await initOCR()
  if (!worker) {
    throw new Error('OCR 引擎初始化失败')
  }
  const {
    data: { text }
  } = await worker.recognize(absolutePath)
  return (text || '').trim()
}

export const destroyOCR = async () => {
  if (initPromise) {
    try {
      await initPromise
    } catch {
      /* ignore init failure during shutdown */
    }
  }
  if (worker) {
    await worker.terminate()
    worker = null
  }
}

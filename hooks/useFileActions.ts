import { useRef } from 'react'
import { exportJson, exportPng, exportSvg, importBoardFile } from '@/lib/editor/exportBoard'
import { getViewCenter } from '@/lib/canvas/viewport'
import { insertImageFiles } from '@/lib/editor/images'
import { FILE_LABELS } from '@/lib/editor/labels'
import { useCanvasStore } from '@/lib/store'

export type FileAction =
  | 'addImage'
  | 'exportPng'
  | 'exportSvg'
  | 'exportJson'
  | 'importJson'
  | 'reset'

const download = (blob: Blob | null, extension: string) => {
  if (!blob) return
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `whiteboard-${Date.now()}.${extension}`
  link.click()
  URL.revokeObjectURL(url)
}

const importFile = async (file: File) => {
  try {
    await importBoardFile(file)
  } catch (error) {
    console.error('Failed to import JSON:', error)
    window.alert(FILE_LABELS.importError)
  }
}

// 書き出し・読み込み・消去。ファイルを選ぶ欄は、返り値の ref を付けて置いておく
export const useFileActions = () => {
  const jsonRef = useRef<HTMLInputElement>(null)
  const imageRef = useRef<HTMLInputElement>(null)

  const run = (action: FileAction) => {
    const { fabricCanvas: canvas, resetAll } = useCanvasStore.getState()
    if (!canvas) return
    if (action === 'exportPng') void exportPng(canvas).then((blob) => download(blob, 'png'))
    else if (action === 'exportSvg') download(exportSvg(canvas), 'svg')
    else if (action === 'exportJson') download(exportJson(canvas), 'json')
    else if (action === 'importJson') jsonRef.current?.click()
    else if (action === 'addImage') imageRef.current?.click()
    else if (window.confirm(FILE_LABELS.resetConfirm)) resetAll()
  }

  // 選んだあと欄を空に戻し、同じファイルをもう一度選べるようにする
  const takeFiles = (input: HTMLInputElement): File[] => {
    const files = [...(input.files ?? [])]
    input.value = ''
    return files
  }
  const handleJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const [file] = takeFiles(e.target)
    if (file) void importFile(file)
  }
  const handleImages = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = takeFiles(e.target)
    const { fabricCanvas: canvas } = useCanvasStore.getState()
    if (canvas && files.length > 0) void insertImageFiles(files, getViewCenter(canvas))
  }

  return { run, jsonRef, imageRef, handleJson, handleImages }
}

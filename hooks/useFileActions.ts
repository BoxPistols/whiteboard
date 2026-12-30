import { useRef } from 'react'
import { downloadBlob } from '@/lib/dom/download'
import { exportJpg, exportJson, exportPng, exportSvg } from '@/lib/editor/exportBoard'
import { FILE_LABELS, NOTICE_LABELS } from '@/lib/editor/labels'
import { openFiles } from '@/lib/editor/openFiles'
import { useCanvasStore } from '@/lib/store'

export type FileAction =
  | 'addImage'
  | 'exportPng'
  | 'exportJpg'
  | 'exportSvg'
  | 'exportJson'
  | 'importJson'
  | 'reset'

const download = (create: () => Blob | null, extension: string) => {
  try {
    const blob = create()
    if (blob) downloadBlob(blob, extension)
    // 全部を隠しているときなど
    else useCanvasStore.getState().showNotice(NOTICE_LABELS.nothingToExport)
  } catch (e) {
    console.error('Failed to export:', e)
    useCanvasStore.getState().showNotice(NOTICE_LABELS.exportFailed)
  }
}

// 書き出し・読み込み・消去。ファイルを選ぶ欄は、返り値の ref を付けて置いておく
export const useFileActions = () => {
  const jsonRef = useRef<HTMLInputElement>(null)
  const imageRef = useRef<HTMLInputElement>(null)

  const run = (action: FileAction) => {
    const { fabricCanvas: canvas, resetAll, cloudLink } = useCanvasStore.getState()
    if (!canvas) return
    const isSynced = !!cloudLink?.isActive
    if (action === 'exportPng') download(() => exportPng(canvas), 'png')
    else if (action === 'exportJpg') download(() => exportJpg(canvas), 'jpg')
    else if (action === 'exportSvg') download(() => exportSvg(canvas), 'svg')
    else if (action === 'exportJson') download(() => exportJson(canvas), 'json')
    else if (action === 'importJson') jsonRef.current?.click()
    else if (action === 'addImage') imageRef.current?.click()
    else if (window.confirm(isSynced ? FILE_LABELS.resetSyncedConfirm : FILE_LABELS.resetConfirm)) {
      resetAll()
    }
  }

  const handleFiles = ({ target }: React.ChangeEvent<HTMLInputElement>) => {
    const files = [...(target.files ?? [])]
    // 同じファイルをもう一度選べるようにする
    target.value = ''
    if (files.length > 0) void openFiles(files)
  }

  return { run, jsonRef, imageRef, handleFiles }
}

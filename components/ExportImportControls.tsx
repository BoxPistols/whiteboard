'use client'

import { useRef } from 'react'
import { useCanvasStore } from '@/lib/store'
import { exportJson, exportPng, exportSvg, importBoardFile } from '@/lib/editor/exportBoard'
import { FILE_LABELS } from '@/lib/editor/labels'
import PopupMenu from './PopupMenu'
import { ChevronDownIcon } from './icons'

const download = (blob: Blob | null, extension: string) => {
  if (!blob) return
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `whiteboard-${Date.now()}.${extension}`
  link.click()
  URL.revokeObjectURL(url)
}

// 書き出し・読み込み・消去をまとめたファイルメニュー
export default function ExportImportControls() {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const canvas = useCanvasStore((s) => s.fabricCanvas)
  const resetAll = useCanvasStore((s) => s.resetAll)

  const importJSON = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target
    const file = input.files?.[0]
    if (!file) return
    try {
      await importBoardFile(file)
    } catch (error) {
      console.error('Failed to import JSON:', error)
      window.alert(FILE_LABELS.importError)
    } finally {
      // 同じファイルを再度選択できるようにする
      input.value = ''
    }
  }

  return (
    <>
      <PopupMenu
        label={FILE_LABELS.menu}
        triggerClassName="flex items-center gap-1 rounded px-2 py-1.5 text-sm text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
        trigger={
          <>
            {FILE_LABELS.menu}
            <ChevronDownIcon size={14} />
          </>
        }
        items={[
          {
            label: FILE_LABELS.exportJson,
            onSelect: () => canvas && download(exportJson(canvas), 'json'),
          },
          {
            label: FILE_LABELS.exportSvg,
            onSelect: () => canvas && download(exportSvg(canvas), 'svg'),
          },
          {
            label: FILE_LABELS.exportPng,
            onSelect: () => canvas && void exportPng(canvas).then((blob) => download(blob, 'png')),
          },
          {
            label: FILE_LABELS.importJson,
            separated: true,
            onSelect: () => fileInputRef.current?.click(),
          },
          {
            label: FILE_LABELS.reset,
            separated: true,
            danger: true,
            onSelect: () => {
              if (window.confirm(FILE_LABELS.resetConfirm)) resetAll()
            },
          },
        ]}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        onChange={(e) => void importJSON(e)}
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
      />
    </>
  )
}

'use client'

import { useRef } from 'react'
import { useCanvasStore, CANVAS_SERIALIZE_PROPS } from '@/lib/store'
import { FILE_LABELS } from '@/lib/editor/labels'
import type { Layer } from '@/types'
import PopupMenu from './PopupMenu'
import { ChevronDownIcon } from './icons'

const EXPORT_VERSION = '1.1.0'

interface BoardFile {
  canvas: object
  layers?: Layer[]
  components?: unknown
  tokens?: unknown
}

const isBoardFile = (raw: unknown): raw is BoardFile => {
  if (!raw || typeof raw !== 'object') return false
  const { canvas, layers } = raw as Partial<BoardFile>
  return !!canvas && typeof canvas === 'object' && (layers === undefined || Array.isArray(layers))
}

const download = (blob: Blob, extension: string) => {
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
  const resetAll = useCanvasStore((s) => s.resetAll)

  const exportAsJSON = () => {
    const { fabricCanvas, layers, components, tokensData } = useCanvasStore.getState()
    if (!fabricCanvas) return
    // 選択中は子の座標が選択枠基準になるため、解除してから書き出す
    fabricCanvas.discardActiveObject()
    const data = {
      canvas: fabricCanvas.toJSON(CANVAS_SERIALIZE_PROPS),
      layers,
      components,
      tokens: tokensData,
      version: EXPORT_VERSION,
      exportedAt: new Date().toISOString(),
    }
    download(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), 'json')
  }

  const exportAsSVG = () => {
    const svg = useCanvasStore.getState().fabricCanvas?.toSVG()
    if (svg) download(new Blob([svg], { type: 'image/svg+xml' }), 'svg')
  }

  const exportAsPNG = () => {
    const { fabricCanvas } = useCanvasStore.getState()
    fabricCanvas?.toCanvasElement().toBlob((blob) => blob && download(blob, 'png'))
  }

  const importJSON = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target
    const file = input.files?.[0]
    if (!file) return
    try {
      const data: unknown = JSON.parse(await file.text())
      if (!isBoardFile(data)) throw new Error('Unsupported file')
      const { mergeComponents, mergeTokens, importCanvas } = useCanvasStore.getState()
      // 配置済みインスタンスとトークン参照が解決できるよう、部品側を先に取り込む
      await mergeComponents(data.components)
      mergeTokens(data.tokens)
      await importCanvas(data.canvas, data.layers ?? [])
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
          { label: FILE_LABELS.exportJson, onSelect: exportAsJSON },
          { label: FILE_LABELS.exportSvg, onSelect: exportAsSVG },
          { label: FILE_LABELS.exportPng, onSelect: exportAsPNG },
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

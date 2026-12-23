import type { DragEvent } from 'react'
import type { fabric } from 'fabric'
import { COMPONENT_DRAG_TYPE } from '@/lib/components/componentConstants'
import { insertImageFiles } from '@/lib/editor/images'
import { useCanvasStore } from '@/lib/store'

const FILE_TYPE = 'Files'

// ボードへのドラッグ&ドロップ。部品のほか、画像ファイルも落とした場所に置ける
export const useBoardDrop = (canvas: fabric.Canvas | null) => {
  const onDragOver = (e: DragEvent) => {
    const { types } = e.dataTransfer
    if (!types.includes(COMPONENT_DRAG_TYPE) && !types.includes(FILE_TYPE)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
  }
  const onDrop = (e: DragEvent) => {
    const { types, files } = e.dataTransfer
    const isFile = types.includes(FILE_TYPE)
    const componentId = e.dataTransfer.getData(COMPONENT_DRAG_TYPE)
    if (!canvas || (!componentId && !isFile)) return
    // 画像以外のファイルでも、ブラウザがそのファイルを開いてボードから離れるのを防ぐ
    e.preventDefault()
    const { x, y } = canvas.getPointer(e.nativeEvent)
    if (componentId) void useCanvasStore.getState().insertInstance(componentId, { x, y })
    else void insertImageFiles([...files], { x, y })
  }
  return { onDragOver, onDrop }
}

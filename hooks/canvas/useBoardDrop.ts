import { useEffect, useState } from 'react'
import type { fabric } from 'fabric'
import { COMPONENT_DRAG_TYPE } from '@/lib/components/componentConstants'
import { isInFloating } from '@/lib/dom/floating'
import { isModalOpen } from '@/lib/editor/modals'
import { openFiles } from '@/lib/editor/openFiles'
import { useCanvasStore } from '@/lib/store'

const FILE_TYPE = 'Files'

const isFileDrag = (e: DragEvent): boolean => !!e.dataTransfer?.types.includes(FILE_TYPE)
// レイヤーの並べ替えや、選んだ文字のドラッグには関わらない。先に受け取ったものがあれば任せる。
// ただし fabric は、ボードに来たドラッグをどれも受け取ったことにするため、数に入れない
const isForBoard = (canvas: fabric.Canvas, e: DragEvent): boolean => {
  const isTaken = e.defaultPrevented && e.target !== canvas.getSelectionElement()
  return !isTaken && (isFileDrag(e) || !!e.dataTransfer?.types.includes(COMPONENT_DRAG_TYPE))
}

// ボードが見えている所か。案内やツールバーのように、ボードに浮かせた道具の上も含む
const isOverBoard = (canvas: fabric.Canvas, e: DragEvent): boolean => {
  if (isInFloating(e.target)) return false
  const { left, right, top, bottom } = canvas.getSelectionElement().getBoundingClientRect()
  return e.clientX >= left && e.clientX < right && e.clientY >= top && e.clientY < bottom
}

// 部品とファイルのドラッグ&ドロップ。画面のどこに落としても受け取り、ブラウザがファイルを開いて
// ボードから離れるのを防ぐ。ボードの上なら落とした場所に、パネルなどの上なら中央に置く。
// ファイルがボードの上にある間は true を返す
export const useBoardDrop = (canvas: fabric.Canvas | null): boolean => {
  const [isFileOver, setIsFileOver] = useState(false)

  useEffect(() => {
    if (!canvas) return
    const handleDragOver = (e: DragEvent) => {
      if (!e.dataTransfer || !isForBoard(canvas, e)) return
      e.preventDefault()
      const canDrop = !isModalOpen()
      e.dataTransfer.dropEffect = canDrop ? 'copy' : 'none'
      setIsFileOver(canDrop && isFileDrag(e) && isOverBoard(canvas, e))
    }
    // 画面の外へ出たときだけ、relatedTarget が無い
    const handleDragLeave = (e: DragEvent) => {
      if (!e.relatedTarget) setIsFileOver(false)
    }
    const handleDrop = (e: DragEvent) => {
      setIsFileOver(false)
      if (!e.dataTransfer || !isForBoard(canvas, e)) return
      e.preventDefault()
      if (isModalOpen()) return
      const at = isOverBoard(canvas, e) ? canvas.getPointer(e) : undefined
      const componentId = e.dataTransfer.getData(COMPONENT_DRAG_TYPE)
      if (componentId) void useCanvasStore.getState().insertInstance(componentId, at)
      else void openFiles([...e.dataTransfer.files], at)
    }
    window.addEventListener('dragover', handleDragOver)
    window.addEventListener('dragleave', handleDragLeave)
    window.addEventListener('drop', handleDrop)
    return () => {
      window.removeEventListener('dragover', handleDragOver)
      window.removeEventListener('dragleave', handleDragLeave)
      window.removeEventListener('drop', handleDrop)
    }
  }, [canvas])
  return isFileOver
}

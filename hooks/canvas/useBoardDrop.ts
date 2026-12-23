import { useEffect, useState } from 'react'
import type { fabric } from 'fabric'
import { scenePointAt } from '@/lib/canvas/viewport'
import { isInFloating } from '@/lib/dom/floating'
import { clientPointOf } from '@/lib/dom/pointer'
import { isModalOpen } from '@/lib/editor/modals'
import { openFiles } from '@/lib/editor/openFiles'
import type { Point2D } from '@/lib/geometry/linear'

const FILE_TYPE = 'Files'

// 選んだ文字のドラッグには関わらない。先に受け取ったものがあれば任せる。
// ただし fabric は、ボードに来たドラッグをどれも受け取ったことにするため、数に入れない
const isForBoard = (canvas: fabric.Canvas, e: DragEvent): boolean => {
  const isTaken = e.defaultPrevented && e.target !== canvas.getSelectionElement()
  return !isTaken && !!e.dataTransfer?.types.includes(FILE_TYPE)
}

// ボードの上なら、その位置。案内やツールバーのように、ボードに浮かせた道具の上も含む
const boardPointOf = (canvas: fabric.Canvas, e: DragEvent): Point2D | null =>
  isInFloating(e.target) ? null : scenePointAt(canvas, clientPointOf(e))

// ファイルのドラッグ&ドロップ。画面のどこに落としても受け取り、ブラウザがファイルを開いて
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
      setIsFileOver(canDrop && !!boardPointOf(canvas, e))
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
      void openFiles([...e.dataTransfer.files], boardPointOf(canvas, e) ?? undefined)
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

import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { internalsOf } from '@/lib/canvas/internals'

// ボードを押してから離すまでの動きを、道具やパネルの上に出ても、ボードが受け取り続けるようにする。
// 押せない（disabled の）ボタンの上ではマウスの動きが届かず、離しても要素がつかまれたままになるため
export const usePointerCapture = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    const { upperCanvasEl } = internalsOf(canvas)
    const capture = (e: PointerEvent) => upperCanvasEl.setPointerCapture(e.pointerId)
    upperCanvasEl.addEventListener('pointerdown', capture)
    return () => upperCanvasEl.removeEventListener('pointerdown', capture)
  }, [canvas])
}

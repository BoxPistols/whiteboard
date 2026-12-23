import { useEffect, useRef, type RefObject } from 'react'
import { isKeyboardFocus } from '@/components/library/keyboardFocus'
import { editScopeOf } from '@/lib/components/editScope'
import { revealBox } from '@/lib/editor/reveal'
import { getSceneBox, unionBoxes } from '@/lib/geometry/absolute'
import { useCanvasStore } from '@/lib/store'

// 部品の編集が始まり、編集の帯が出たときに行うこと。
// actionsRef は帯のボタンの並びで、最後のボタンが「完了」
export const useComponentEditStart = (actionsRef: RefObject<HTMLElement | null>) => {
  // 編集中に部品の名前を変えても、始めたときの動きを繰り返さないよう、置いてあったものの ID で見分ける
  const editId = useCanvasStore((s) => s.componentEdit?.instance.id)
  const isBusy = useCanvasStore((s) => s.isComponentEditBusy)
  const isByKeyboard = useRef(false)

  // 編集する要素が、帯やほかの道具に隠れていたら、見える所まで画面を動かす
  useEffect(() => {
    const { fabricCanvas: canvas, componentEdit } = useCanvasStore.getState()
    if (!canvas || !editId) return
    const boxes = canvas.getObjects().filter(editScopeOf(componentEdit)).map(getSceneBox)
    if (boxes.length > 0) revealBox(canvas, unionBoxes(boxes))
  }, [editId])

  // 始めるのに押したボタンは、編集が始まると消える。押した時点で、キーで操作しているかを見ておく
  useEffect(
    () =>
      useCanvasStore.subscribe((state, previous) => {
        if (!state.isComponentEditBusy || previous.isComponentEditBusy) return
        isByKeyboard.current = !state.componentEdit && isKeyboardFocus()
      }),
    []
  )
  // キーで始めたときは、道具の列を Tab で通らずに編集を終えられるようにする
  useEffect(() => {
    if (!editId || isBusy || !isByKeyboard.current) return
    isByKeyboard.current = false
    actionsRef.current?.querySelector<HTMLElement>('button:last-child')?.focus()
  }, [editId, isBusy, actionsRef])
}

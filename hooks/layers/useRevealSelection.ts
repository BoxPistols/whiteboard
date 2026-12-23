import { useEffect, useRef, type RefObject } from 'react'
import { selectLayers } from '@/lib/editor/layerSelection'
import { ancestorsOf, getLayerTree, isExpanded, pickOutermost } from '@/lib/editor/layerTree'
import { useCanvasStore } from '@/lib/store'
import { findRowElement } from './layerElements'

// 最後に見せた選択。同じものを選んだまま利用者が閉じた入れ物を、
// 一覧を開き直したときに勝手に開かないよう、画面から消えても覚えておく
let shownKey = ''

const keyOf = (ids: string[]): string => ids.join()

// 一覧の行から選ぶ。押した行はもう見えているため、一覧は動かさない
export const selectFromList = (ids: string[]): void => {
  shownKey = keyOf(ids)
  selectLayers(ids)
}

// ボードで選んだものの行を見せる。閉じた入れ物の中なら開き、見えるところまで一覧を動かす
export const useRevealSelection = (listRef: RefObject<HTMLElement | null>): void => {
  const key = useCanvasStore((s) => keyOf(s.selectedLayerIds))
  const isRestoring = useCanvasStore((s) => s.isUndoRedoAction)
  const target = useRef<string | undefined>(useCanvasStore.getState().selectedLayerIds[0])

  useEffect(() => {
    // 取り消しの途中では、選択がいったん空になる。選び直したとみなして、閉じた入れ物を開かない
    if (isRestoring || key === shownKey) return
    shownKey = key
    const { layers, selectedLayerIds, setLayersExpanded } = useCanvasStore.getState()
    const tree = getLayerTree(layers)
    const selected = pickOutermost(tree, selectedLayerIds)
    const closed = selected.flatMap((l) => ancestorsOf(tree, l)).filter((l) => !isExpanded(l))
    target.current = selected[0]?.id
    if (closed.length > 0) {
      setLayersExpanded(
        closed.map((l) => l.id),
        true
      )
    }
  }, [key, isRestoring])

  // 入れ物を開いたときは、中の行が描かれてから動かす
  useEffect(() => {
    const row = target.current && findRowElement(listRef.current, target.current)
    if (!row) return
    target.current = undefined
    row.scrollIntoView?.({ block: 'nearest' })
  })
}

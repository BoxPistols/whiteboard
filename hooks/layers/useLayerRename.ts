import { useCallback, type RefObject } from 'react'
import { useRenaming } from '@/hooks/useRenaming'
import { useCanvasStore } from '@/lib/store'
import { findRowElement } from './layerElements'

// 行の中で名前を書き換える。キーで始めたときは、終えた後に行へ戻る
export const useLayerRename = (listRef: RefObject<HTMLElement | null>) => {
  const { renamingId, startRenaming, endRenaming } = useRenaming((id) =>
    findRowElement(listRef.current, id)?.focus()
  )
  const rename = useCallback(
    (id: string, name: string) => {
      // 空にしたときは、元の名前のままにする
      if (name.trim()) useCanvasStore.getState().updateLayerName(id, name.trim())
      endRenaming()
    },
    [endRenaming]
  )
  return { renamingId, startRenaming, endRenaming, rename }
}

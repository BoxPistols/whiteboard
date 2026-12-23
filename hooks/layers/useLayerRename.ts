import { useCallback, useState } from 'react'
import { useCanvasStore } from '@/lib/store'

interface Renaming {
  id: string
  // キー操作で始めたときは、終えた後に行へフォーカスを戻す
  isFromKey: boolean
}

// 行の中で名前を書き換える
export const useLayerRename = () => {
  const [renaming, setRenaming] = useState<Renaming | null>(null)
  const startRename = useCallback(
    (id: string, isFromKey = false) => setRenaming({ id, isFromKey }),
    []
  )
  const stopRename = useCallback(() => setRenaming(null), [])
  const rename = useCallback((id: string, name: string) => {
    // 空にしたときは、元の名前のままにする
    if (name.trim()) useCanvasStore.getState().updateLayerName(id, name.trim())
    setRenaming(null)
  }, [])
  return { renaming, startRename, stopRename, rename }
}

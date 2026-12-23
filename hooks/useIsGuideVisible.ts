import { useEffect, useRef, useState } from 'react'
import { useCanvasStore } from '@/lib/store'
import { useReleaseTimer } from './useReleaseTimer'

// 要素が無くなってから、案内を出すまでの間。
// 空の文字を閉じたクリックの続きが、現れたばかりの案内のボタンに当たらないようにする
const APPEAR_DELAY_MS = 400

// 空のボードの案内を出すか。ページを開いたときはすぐに出す。
// 開いている間に空になったときは、ポインターを離して少したってから出す
export const useIsGuideVisible = (): boolean => {
  const isEmpty = useCanvasStore(
    (s) =>
      s.pagesInitialized && !s.componentEdit && s.layers.length === 0 && s.selectedTool === 'select'
  )
  const openedPageId = useCanvasStore((s) => s.loadedPageId)
  const [isReady, setIsReady] = useState(false)
  // 開いてから、もう案内を隠したページ
  const usedPageId = useRef<string | null | undefined>(undefined)
  const releaseTimer = useReleaseTimer(APPEAR_DELAY_MS)

  useEffect(() => {
    const timer = releaseTimer.current
    const isUsed = usedPageId.current === openedPageId
    if (!isEmpty) usedPageId.current = openedPageId
    else if (!isUsed) usedPageId.current = undefined
    setIsReady(isEmpty && !isUsed)
    if (isEmpty) timer?.start(() => setIsReady(true))
    return () => timer?.cancel()
  }, [isEmpty, openedPageId, releaseTimer])

  return isEmpty && isReady
}

import { useEffect, useRef, useState } from 'react'
import { useCanvasStore } from '@/lib/store'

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
  const isPressed = useRef(false)

  useEffect(() => {
    const isUsed = usedPageId.current === openedPageId
    if (!isEmpty) usedPageId.current = openedPageId
    else if (!isUsed) usedPageId.current = undefined
    setIsReady(isEmpty && !isUsed)

    let timer: ReturnType<typeof setTimeout> | undefined
    const wait = () => {
      clearTimeout(timer)
      if (isEmpty && !isPressed.current) timer = setTimeout(() => setIsReady(true), APPEAR_DELAY_MS)
    }
    const handleDown = () => {
      isPressed.current = true
      wait()
    }
    const handleUp = () => {
      isPressed.current = false
      wait()
    }
    wait()
    window.addEventListener('pointerdown', handleDown, true)
    window.addEventListener('pointerup', handleUp, true)
    window.addEventListener('pointercancel', handleUp, true)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('pointerdown', handleDown, true)
      window.removeEventListener('pointerup', handleUp, true)
      window.removeEventListener('pointercancel', handleUp, true)
    }
  }, [isEmpty, openedPageId])

  return isEmpty && isReady
}

import { useEffect, type RefObject } from 'react'
import { isInLaterModal, isInNestedFloating } from '@/lib/dom/floating'

// 開いている小窓を、その外側を押したときと、画面を覆う表示を開いたときに閉じる。
// 開いた元のボタンは除く（もう一度押したときの開閉は、ボタンの側で決める）
export const useDismiss = (
  ref: RefObject<HTMLElement | null>,
  onClose: () => void,
  opener?: HTMLElement | null
) => {
  useEffect(() => {
    const handlePress = (e: Event) => {
      const target = e.target as Node
      if (ref.current?.contains(target) || opener?.contains(target)) return
      if (!isInNestedFloating(ref.current, target)) onClose()
    }
    const handleFocus = (e: Event) => {
      if (isInLaterModal(ref.current, e.target)) onClose()
    }
    // 指で触れたときも、キャンバスの処理より先に閉じる
    document.addEventListener('pointerdown', handlePress, true)
    document.addEventListener('focusin', handleFocus)
    return () => {
      document.removeEventListener('pointerdown', handlePress, true)
      document.removeEventListener('focusin', handleFocus)
    }
  }, [ref, onClose, opener])
}

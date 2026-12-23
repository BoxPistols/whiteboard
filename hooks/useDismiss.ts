import { useEffect, type RefObject } from 'react'
import { isInNestedFloating } from '@/lib/dom/floating'

// 開いている小窓を、その外側を押したときに閉じる。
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
    // 指で触れたときも、キャンバスの処理より先に閉じる
    document.addEventListener('pointerdown', handlePress, true)
    return () => document.removeEventListener('pointerdown', handlePress, true)
  }, [ref, onClose, opener])
}

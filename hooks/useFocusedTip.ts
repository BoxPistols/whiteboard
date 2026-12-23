import { useEffect, useState } from 'react'
import { isKeyboardFocus } from '@/lib/dom/focusReturn'
import { tipTargetOf } from '@/lib/dom/tipTarget'

// キー操作でフォーカスが当たった部品。次のキーを押すか、フォーカスが外れたら消す
export const useFocusedTip = (): HTMLElement | null => {
  const [target, setTarget] = useState<HTMLElement | null>(null)

  useEffect(() => {
    const handleFocus = ({ target: focused }: FocusEvent) => {
      const next = tipTargetOf(focused)
      setTarget(next === focused && isKeyboardFocus() ? next : null)
    }
    const hide = () => setTarget(null)

    window.addEventListener('focusin', handleFocus, true)
    window.addEventListener('focusout', hide, true)
    window.addEventListener('pointerdown', hide, true)
    window.addEventListener('keydown', hide, true)
    return () => {
      window.removeEventListener('focusin', handleFocus, true)
      window.removeEventListener('focusout', hide, true)
      window.removeEventListener('pointerdown', hide, true)
      window.removeEventListener('keydown', hide, true)
    }
  }, [])

  return target
}

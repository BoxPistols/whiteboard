import { useEffect, type RefObject } from 'react'

// メニューのフォーカス。開いたらメニューへ移り、閉じたら元の場所へ戻る。
// ほかのウィンドウへ移ったら閉じる
export const useMenuFocus = (ref: RefObject<HTMLElement | null>, onClose: () => void): void => {
  useEffect(() => {
    const previous = document.activeElement
    ref.current?.focus({ preventScroll: true })
    return () => {
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true })
    }
  }, [ref])

  useEffect(() => {
    window.addEventListener('blur', onClose)
    return () => window.removeEventListener('blur', onClose)
  }, [onClose])
}

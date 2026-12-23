import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { getFocusables } from '@/lib/dom/focus'
import { isKeyboardFocus } from '@/lib/dom/focusReturn'
import type { PanelSide } from '@/lib/editor/panels'

// ボタンからキーでパネルを開いたら中へ移り、中にいる間に閉じたら、そのボタンへ戻る。
// ボードを操作している間に開いたとき（⌘\ など）は、そのままボードの操作を続けられるようにする
export const usePanelFocus = (ref: RefObject<HTMLElement | null>, side: PanelSide): void => {
  // 開く元になったボタン
  const openerRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    const panel = ref.current
    const opener = document.activeElement as HTMLElement | null
    // 左右をまとめて開いたときは、先に移った方に留まる
    if (!panel || !isKeyboardFocus() || opener?.closest('aside')) return
    openerRef.current = opener
    getFocusables(panel)[0]?.focus()
  }, [ref, side])

  // 閉じた後では、中にいたかどうかが分からなくなる
  useLayoutEffect(() => {
    const panel = ref.current
    return () => {
      if (panel?.contains(document.activeElement)) openerRef.current?.focus()
    }
  }, [ref])
}

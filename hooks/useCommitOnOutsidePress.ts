import { useEffect, useRef, type RefObject } from 'react'

// 入力欄の外を押したとき、選択対象が切り替わる前に入力中の値を確定する。
// blur を待つと、キャンバス側の選択が先に変わり別の要素へ適用されてしまう。
export const useCommitOnOutsidePress = (
  ref: RefObject<HTMLElement | null>,
  commit: () => void
): void => {
  const commitRef = useRef(commit)
  useEffect(() => {
    commitRef.current = commit
  })
  useEffect(() => {
    const handlePress = (e: Event) => {
      const el = ref.current
      if (el && document.activeElement === el && !el.contains(e.target as Node)) commitRef.current()
    }
    // 小窓が閉じるより先に受け取れるよう、いちばん早く届くイベントを使う
    document.addEventListener('pointerdown', handlePress, true)
    return () => document.removeEventListener('pointerdown', handlePress, true)
  }, [ref])
}

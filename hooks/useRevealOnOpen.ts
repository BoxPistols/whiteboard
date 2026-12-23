import { useLayoutEffect } from 'react'
import type { PanelSide } from '@/lib/editor/panels'
import { isSelectionInView, revealSelection } from '@/lib/editor/reveal'

// パネルを出すとボードの見える範囲が狭くなるため、選択中の要素が隠れた分だけボードを動かす
export const useRevealOnOpen = (side: PanelSide) => {
  // ボードの大きさが変わる前に、開く前の見え方を確かめる
  useLayoutEffect(() => {
    // 離れた場所を見ているときは、選択中の要素まで連れ戻さない
    if (!isSelectionInView()) return
    // ボードの大きさは、パネルを置いたあとの描画で変わる。それを待ってから確かめる
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(revealSelection)
    })
    return () => cancelAnimationFrame(frame)
  }, [side])
}

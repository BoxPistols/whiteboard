import { useEffect } from 'react'
import type { PanelSide } from '@/lib/editor/panels'
import { revealSelection } from '@/lib/editor/reveal'

// パネルを出すとボードの見える範囲が狭くなるため、選択中の要素が隠れた分だけボードを動かす
export const useRevealOnOpen = (side: PanelSide) => {
  useEffect(() => {
    // ボードの大きさは、パネルを置いたあとの描画で変わる。それを待ってから確かめる
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(revealSelection)
    })
    return () => cancelAnimationFrame(frame)
  }, [side])
}

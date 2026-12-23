import { useEffect, useRef } from 'react'
import { useIsWriting } from '@/hooks/canvas/useIsWriting'
import { getOpenSheet, setOpenSheet, type PanelSide } from '@/lib/editor/panels'
import { useCanvasStore } from '@/lib/store'
import { useReleaseTimer } from './useReleaseTimer'

// 書き終えてから、パネルを開き直すまでの間。続けて別の文字を書くタップが、パネルに当たらないようにする
const REOPEN_DELAY_MS = 400

// 狭い画面で文字を書いている間は、操作バーの「完了」が見えるように、下のパネルをたたむ。
// 書き終えたら、たたんだパネルを開き直す
export const useSheetFolding = (isWide: boolean) => {
  const isFolding = useIsWriting(useCanvasStore((s) => s.fabricCanvas)) && !isWide
  const folded = useRef<PanelSide | null>(null)
  const releaseTimer = useReleaseTimer(REOPEN_DELAY_MS)

  useEffect(() => {
    const timer = releaseTimer.current
    if (isFolding) {
      const side = getOpenSheet()
      if (!side) return
      folded.current = side
      setOpenSheet(null)
    } else if (folded.current) {
      timer?.start(() => {
        // 待っている間に、ほかのパネルを開いていたら、そのままにする
        if (!getOpenSheet()) setOpenSheet(folded.current)
        folded.current = null
      })
      return () => timer?.cancel()
    }
  }, [isFolding, releaseTimer])
}

'use client'

import Toolbar from '@/components/Toolbar'
import { useIsWriting } from '@/hooks/canvas/useIsWriting'
import { useCanvasStore } from '@/lib/store'
import BackToContent from './BackToContent'
import SelectionBar from './SelectionBar'
import ViewControls from './ViewControls'

interface DockProps {
  isWide: boolean
}

// 画面の下に並べる道具。
// 広い画面では、ツールバーを中央に置き、右に表示の操作を並べる。
// 左右のパネルで場所が足りなくなると、まずツールバーが左へ寄り、さらに狭いと2段になる。
// 狭い画面では、選んだ要素の操作をツールバーの上に固定する
export default function Dock({ isWide }: DockProps) {
  const isWriting = useIsWriting(useCanvasStore((s) => s.fabricCanvas))

  return (
    <div
      className="pointer-events-none absolute inset-x-0 z-10 [container-type:inline-size]"
      // 端末のキーボードが出ている間は、その上に出す
      style={{ bottom: 'var(--keyboard, 0px)' }}
    >
      <BackToContent />
      {isWide ? (
        <div className="flex items-end gap-2 p-3 [@container_(max-width:740px)]:flex-col-reverse [@container_(max-width:740px)]:items-center">
          <span className="min-w-0 flex-[1_1_272px] [@container_(max-width:740px)]:hidden" />
          <Toolbar />
          <div className="flex flex-[1_0_272px] justify-end [@container_(max-width:740px)]:flex-none">
            <ViewControls />
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-2 px-2 pb-[max(8px,env(safe-area-inset-bottom))]">
          <SelectionBar />
          {!isWriting && <Toolbar isWide={false} />}
        </div>
      )}
    </div>
  )
}

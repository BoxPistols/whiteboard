'use client'

import Toolbar from '@/components/Toolbar'
import { useIsWriting } from '@/hooks/canvas/useIsWriting'
import { useCanvasStore } from '@/lib/store'
import BackToContent from './BackToContent'
import SelectionBar from './SelectionBar'
import ViewControls from './ViewControls'

// 左右のパネルでボードがとても狭いとき、マウスで使うボタンを小さくして、ボードを隠す段を減らす。
// 文字の大きさに合わせて広がらないよう、px で決める
const TIGHT_CLASS =
  '[@container_(max-width:27rem)]:p-2 [@media(pointer:fine)]:[@container_(max-width:27rem)]:[&_button]:!h-[32px] [@media(pointer:fine)]:[@container_(max-width:27rem)]:[&_button]:!min-w-[32px]'

interface DockProps {
  isRoomy: boolean
}

// 画面の下に並べる道具。
// マウス用の道具まで並べられる画面では、ツールバーを中央に置き、右に表示の操作を並べる。
// 左右のパネルで場所が足りなくなると、まずツールバーが左へ寄り、さらに狭いと2段になる。
// 指の端末と狭い窓では、選んだ要素の操作をツールバーの上に固定する
export default function Dock({ isRoomy }: DockProps) {
  const isWriting = useIsWriting(useCanvasStore((s) => s.fabricCanvas))

  return (
    <div
      className="pointer-events-none absolute inset-x-0 z-10 [container-type:inline-size]"
      // 端末のキーボードが出ている間は、その上に出す
      style={{ bottom: 'var(--keyboard, 0px)' }}
    >
      <BackToContent />
      {isRoomy ? (
        <div
          data-overlay="bottom"
          className={`flex items-end gap-2 p-3 stacked:flex-col-reverse stacked:items-center ${TIGHT_CLASS}`}
        >
          <span className="min-w-0 flex-[1_1_17rem] stacked:hidden" />
          <Toolbar />
          <div className="flex flex-[1_0_17rem] justify-end stacked:flex-none">
            <ViewControls />
          </div>
        </div>
      ) : (
        <div
          data-overlay="bottom"
          className="flex flex-col items-center gap-2 px-2 pb-[max(8px,env(safe-area-inset-bottom))] [@container_(max-width:24rem)]:px-1"
        >
          <SelectionBar />
          {!isWriting && <Toolbar isRoomy={false} />}
        </div>
      )}
    </div>
  )
}

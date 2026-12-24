'use client'

import { useCanvasStore } from '@/lib/store'
import CloudIndicator from './CloudIndicator'
import Notice from './Notice'
import SaveIndicator from './SaveIndicator'

// ボードの上の中央に出す知らせ。閉じるまで残る失敗の下に、数秒で消える結果を並べる。
// 保存できない間は残り続けるため、開いたメニューや小窓の項目を隠さないよう、それらの下に重ねる
export default function NoticeArea() {
  // 部品を編集している間は、同じ場所に出ている案内（完了・やめる）の下に出す
  const isBelowBanner = useCanvasStore((s) => !!s.componentEdit)
  return (
    <div
      className={`pointer-events-none absolute inset-x-2 z-[55] flex flex-col items-center gap-2 ${
        isBelowBanner ? 'top-[6.75rem] touch:top-[8.5rem]' : 'top-16 touch:top-[4.5rem]'
      }`}
    >
      <SaveIndicator />
      <CloudIndicator />
      <Notice />
    </div>
  )
}

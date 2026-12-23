'use client'

import { useCanvasStore } from '@/lib/store'
import Notice from './Notice'
import SaveIndicator from './SaveIndicator'

// ボードの上の中央に出す知らせ。閉じるまで残る失敗の下に、数秒で消える結果を並べる
export default function NoticeArea() {
  // 部品を編集している間は、同じ場所に出ている案内（完了・やめる）の下に出す
  const isBelowBanner = useCanvasStore((s) => !!s.componentEdit)
  return (
    <div
      className={`pointer-events-none absolute inset-x-2 z-[80] flex flex-col items-center gap-2 ${
        isBelowBanner ? 'top-[108px] touch:top-[136px]' : 'top-16 touch:top-[72px]'
      }`}
    >
      <SaveIndicator />
      <Notice />
    </div>
  )
}

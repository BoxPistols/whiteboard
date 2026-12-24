'use client'

import GestureList from '@/components/help/GestureList'
import ShortcutList from '@/components/help/ShortcutList'
import Dialog from '@/components/ui/Dialog'
import { HELP_LABELS } from '@/lib/editor/labels'
import { useCanvasStore } from '@/lib/store'

// 使い方とキー操作。できることを1画面で見渡せるようにし、キーもここで変えられる
export default function ShortcutsModal() {
  const isOpen = useCanvasStore((s) => s.showShortcutsModal)
  const setIsOpen = useCanvasStore((s) => s.setShowShortcutsModal)
  if (!isOpen) return null

  return (
    <Dialog
      title={HELP_LABELS.open}
      onClose={() => setIsOpen(false)}
      // 一覧をなるべく1画面に収めるため、ほかの画面より縦に広く使う
      className="max-w-5xl sm:!max-h-[calc(100dvh-2rem)]"
    >
      <GestureList />
      <div className="my-3 border-t border-line" />
      <ShortcutList />
    </Dialog>
  )
}

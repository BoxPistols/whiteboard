'use client'

import { FitIcon } from '@/components/icons'
import Button from '@/components/ui/Button'
import { FLOATING_CLASS } from '@/components/ui/styles'
import { useIsContentOutOfView } from '@/hooks/canvas/useIsContentOutOfView'
import { runCommand } from '@/lib/commands/commands'
import { ZOOM_LABELS } from '@/lib/editor/labels'
import { useCanvasStore } from '@/lib/store'

// 画面を動かして、置いたものが1つも見えなくなったときに、戻るためのボタンを出す
export default function BackToContent() {
  const isOut = useIsContentOutOfView(useCanvasStore((s) => s.fabricCanvas))
  if (!isOut) return null
  return (
    <div className="flex justify-center pb-2">
      <Button
        onClick={() => runCommand('zoomToFit')}
        className={`pointer-events-auto ${FLOATING_CLASS}`}
      >
        <FitIcon size={16} />
        {ZOOM_LABELS.back}
      </Button>
    </div>
  )
}

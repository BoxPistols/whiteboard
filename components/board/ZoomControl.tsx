'use client'

import { MinusIcon, PlusIcon } from '@/components/icons'
import Button from '@/components/ui/Button'
import NumberInput from '@/components/ui/NumberInput'
import PopoverButton from '@/components/ui/PopoverButton'
import { useShortcutText } from '@/hooks/useShortcutText'
import { MAX_ZOOM, MIN_ZOOM } from '@/lib/canvas/viewport'
import { canRunCommand, runCommand } from '@/lib/commands/commands'
import { ZOOM_LABELS } from '@/lib/editor/labels'
import { useCanvasStore } from '@/lib/store'
import CommandButton from './CommandButton'

const VIEW_COMMANDS = ['zoomToFit', 'zoomToSelection', 'resetZoom']

// 倍率の表示と変更
export default function ZoomControl() {
  const zoom = Math.round(useCanvasStore((s) => s.zoom))
  const setZoom = useCanvasStore((s) => s.setZoom)
  const textOf = useShortcutText()

  return (
    <>
      <CommandButton id="zoomOut" Icon={MinusIcon} />
      <PopoverButton
        label={ZOOM_LABELS.menu}
        value={`${zoom}%`}
        side="top"
        gap={12}
        className="px-1 text-sm tabular-nums"
        popoverClassName="w-60"
        face={<span className="w-11 text-center">{zoom}%</span>}
      >
        {(close) => (
          <>
            <NumberInput
              label={ZOOM_LABELS.percent}
              value={zoom}
              onChange={setZoom}
              min={MIN_ZOOM}
              max={MAX_ZOOM}
              mark={ZOOM_LABELS.percent}
              unit="%"
            />
            <div className="mt-1 flex flex-col">
              {VIEW_COMMANDS.map((id) => (
                <Button
                  key={id}
                  variant="ghost"
                  disabled={!canRunCommand(id)}
                  onClick={() => {
                    runCommand(id)
                    close()
                  }}
                  className="justify-between px-2"
                >
                  {textOf(id).label}
                  <kbd className="font-sans text-xs text-sub touch:hidden">{textOf(id).keys}</kbd>
                </Button>
              ))}
            </div>
          </>
        )}
      </PopoverButton>
      <CommandButton id="zoomIn" Icon={PlusIcon} />
    </>
  )
}

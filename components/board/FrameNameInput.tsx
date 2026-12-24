'use client'

import TextInput from '@/components/ui/TextInput'
import { useFrameRename } from '@/hooks/canvas/useFrameRename'
import { EDITOR_LABELS } from '@/lib/editor/labels'
import { useCanvasStore } from '@/lib/store'

const MIN_WIDTH = 160

// フレームの見出しの上に重ねる、名前の入力欄（見出しをダブルクリックすると出る）
export default function FrameNameInput() {
  const { renaming, close } = useFrameRename(useCanvasStore((s) => s.fabricCanvas))
  if (!renaming) return null
  const { frame, box } = renaming

  const rename = (name: string) => {
    const { layers, updateLayerName } = useCanvasStore.getState()
    const layer = layers.find((l) => l.objectId === frame.data?.id)
    // レイヤーの名前も一緒に変わる
    if (layer && name.trim()) updateLayerName(layer.id, name.trim())
    close()
  }
  return (
    <div
      className="absolute z-20"
      style={{ left: box.left - 4, top: box.top - 4, width: Math.max(MIN_WIDTH, box.width + 16) }}
    >
      <TextInput
        label={EDITOR_LABELS.frameName}
        value={frame.data?.name ?? ''}
        isAutoFocus
        onCommit={rename}
        onCancel={close}
        className="!h-7 !px-1 !text-xs"
      />
    </div>
  )
}

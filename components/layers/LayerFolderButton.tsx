import { FolderPlusIcon } from '@/components/icons'
import Button from '@/components/ui/Button'
import { LAYER_MENU_LABELS } from '@/lib/editor/labels'
import { getLayerTree, pickOutermost } from '@/lib/editor/layerTree'
import { useCanvasStore } from '@/lib/store'
import type { Layer } from '@/types'

type FolderAction = Extract<keyof typeof LAYER_MENU_LABELS, 'group' | 'createFolder'>

interface LayerFolderButtonProps {
  onAction: (action: FolderAction) => void
}

const getAction = (selected: Layer[]): FolderAction => {
  const isFolderOnly = selected.length === 1 && selected[0].type === 'FRAME'
  return selected.length > 0 && !isFolderOnly ? 'group' : 'createFolder'
}

// 一覧の下に置く、フォルダを作るボタン。選んでいるものがあれば、それをまとめる
export default function LayerFolderButton({ onAction }: LayerFolderButtonProps) {
  // 部品の中身にはフォルダを残せない
  const isEditing = useCanvasStore((s) => !!s.componentEdit)
  const layers = useCanvasStore((s) => s.layers)
  const selectedIds = useCanvasStore((s) => s.selectedLayerIds)
  const action = getAction(pickOutermost(getLayerTree(layers), selectedIds))
  if (isEditing) return null
  return (
    <div className="flex-shrink-0 border-t border-line p-1 [@media(max-height:30rem)]:hidden">
      <Button
        variant="ghost"
        onClick={() => {
          useCanvasStore.getState().commitEdits()
          onAction(action)
        }}
        className="w-full !justify-start !px-2"
      >
        <FolderPlusIcon size={16} className="text-sub" />
        {LAYER_MENU_LABELS[action]}
      </Button>
    </div>
  )
}

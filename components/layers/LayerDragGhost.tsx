import DragGhost from '@/components/ui/DragGhost'
import { FLOATING_CLASS } from '@/components/ui/styles'
import type { LayerIconType } from '@/hooks/layers/useLayerIconTypes'
import type { PointerDrag } from '@/hooks/usePointerDrag'
import { LAYER_LABELS, quote } from '@/lib/editor/labels'
import {
  getLayerTree,
  parentOf,
  pickOutermost,
  type DropPlace,
  type LayerTree,
} from '@/lib/editor/layerTree'
import { useCanvasStore } from '@/lib/store'
import type { Layer } from '@/types'
import LayerIcon from './LayerIcon'

interface LayerDragGhostProps {
  // つかんでいるレイヤーの id
  drag: PointerDrag<string[]>
  place: DropPlace | null
  iconTypes: Map<string, LayerIconType>
}

// 離すと所属がどう変わるか。同じ入れ物の中で並べ替えるだけのときは出さない
const getHint = (tree: LayerTree, moved: Layer[], place: DropPlace | null): string | null => {
  if (!place) return null
  if (place.zone === 'merge') return LAYER_LABELS.mergeHint
  const parent = place.parentId ? tree.byId.get(place.parentId) : undefined
  if (moved.every((l) => parentOf(tree, l) === parent)) return null
  return parent ? `${quote(parent.name)}${LAYER_LABELS.enterHint}` : LAYER_LABELS.leaveHint
}

// 一覧でつかんでいる行の写し。離すとどうなるかを添える
export default function LayerDragGhost({ drag, place, iconTypes }: LayerDragGhostProps) {
  const tree = useCanvasStore((s) => getLayerTree(s.layers))
  const moved = pickOutermost(tree, drag.item)
  const [first] = moved
  if (!first) return null
  const hint = getHint(tree, moved, place)
  return (
    <DragGhost drag={drag}>
      <span className={`flex max-w-72 flex-col rounded-md px-2 py-1 ${FLOATING_CLASS}`}>
        <span className="flex items-center gap-1.5 text-sm">
          <LayerIcon type={iconTypes.get(first.objectId) ?? first.type} />
          <span className="truncate">
            {moved.length > 1 ? `${moved.length}${LAYER_LABELS.items}` : first.name}
          </span>
        </span>
        {hint && <span className="truncate text-xs text-accent-ink">{hint}</span>}
      </span>
    </DragGhost>
  )
}

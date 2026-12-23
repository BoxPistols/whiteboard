'use client'

import { memo } from 'react'
import { ChevronDownIcon, ChevronRightIcon, GripIcon } from '@/components/icons'
import type { MenuItem } from '@/components/ui/Menu'
import TextInput from '@/components/ui/TextInput'
import type { LayerIconType } from '@/hooks/layers/useLayerIconTypes'
import { DRAG_GRIP_ATTRIBUTE } from '@/lib/dom/dragGesture'
import { keepBoardFocus } from '@/lib/dom/focus'
import { LAYER_LABELS } from '@/lib/editor/labels'
import { ancestorsOf, getLayerTree, isExpanded, type DropPlace } from '@/lib/editor/layerTree'
import { useCanvasStore } from '@/lib/store'
import type { Layer } from '@/types'
import LayerIcon from './LayerIcon'
import LayerRowActions from './LayerRowActions'

const EDGE_PX = 8
const INDENT_PX = 16

interface LayerRowProps {
  layer: Layer
  iconType: LayerIconType
  depth: number
  hasChildren: boolean
  // Tab で入ったときに、フォーカスを受け取る行か
  isTabStop: boolean
  isRenaming: boolean
  isDragged: boolean
  // ドラッグ中のものがこの行のどこに入るか
  drop: DropPlace | null
  // ドラッグ中のものが、この入れ物の中の、ほかの行の前後に入るか
  isDropParent: boolean
  getMenu: () => MenuItem[][]
  onMenuSelect: (id: string) => void
  onRenameStart: (id: string) => void
  onRename: (id: string, name: string) => void
  onRenameCancel: () => void
}

const indentOf = (depth: number): number => EDGE_PX + depth * INDENT_PX

// 途中で切れている名前だけ、マウスを止めると全体を読めるようにする。
// 名前を変えた直後など、マウスの下で欄が入れ替わったときは enter が届かないため、over で受ける
const showFullName = ({ currentTarget: el }: React.MouseEvent<HTMLElement>) => {
  el.title = el.scrollWidth > el.clientWidth ? (el.textContent ?? '') : ''
}

// 落とす場所の目印。行が動かないよう、上に重ねて描く
const DropMark = ({ zone, depth }: DropPlace) =>
  zone === 'inside' || zone === 'merge' ? (
    <span className="pointer-events-none absolute inset-0 z-10 rounded border-2 border-accent bg-accent/10" />
  ) : (
    <span
      className={`pointer-events-none absolute right-0 z-10 h-0.5 bg-accent ${
        zone === 'above' ? '-top-px' : '-bottom-px'
      }`}
      style={{ left: indentOf(depth) }}
    />
  )

// レイヤー1つ分の行。数が多くても重くならないよう、選択とホバーは自分の分だけを読む
const LayerRow = memo(function LayerRow({
  layer,
  iconType,
  depth,
  hasChildren,
  isTabStop,
  isRenaming,
  isDragged,
  drop,
  isDropParent,
  getMenu,
  onMenuSelect,
  onRenameStart,
  onRename,
  onRenameCancel,
}: LayerRowProps) {
  const isSelected = useCanvasStore((s) => s.selectedLayerIds.includes(layer.id))
  const isInSelected = useCanvasStore(
    (s) =>
      depth > 0 &&
      ancestorsOf(getLayerTree(s.layers), layer).some((l) => s.selectedLayerIds.includes(l.id))
  )
  const isHovered = useCanvasStore((s) => s.hoveredObjectId === layer.objectId)
  const isOpen = isExpanded(layer)
  const ToggleIcon = isOpen ? ChevronDownIcon : ChevronRightIcon
  const background = isSelected
    ? 'bg-accent/20'
    : isHovered
      ? 'bg-hover'
      : isInSelected
        ? 'bg-accent/5'
        : ''
  // 隠したものは、名前を読める濃さ（背景との差 4.5:1 以上）を残して薄くする
  // 選んでいる間は、地の色と近づいて読みにくくなるため、薄くしない
  const fade = isDragged ? 'opacity-50' : layer.visible || isSelected ? '' : 'opacity-70'

  return (
    <div
      role="treeitem"
      aria-label={layer.name}
      aria-level={depth + 1}
      aria-selected={isSelected}
      aria-expanded={hasChildren ? isOpen : undefined}
      data-layer-id={layer.id}
      tabIndex={isTabStop ? 0 : -1}
      style={{ paddingLeft: indentOf(depth) }}
      className={`group/row relative flex h-7 items-center gap-1 pr-1 focus-visible:-outline-offset-2 touch:h-11 touch:pr-0 ${
        // 名前の入力中は、文字を選べるようにする
        isRenaming ? '' : 'select-none [-webkit-touch-callout:none]'
      } ${background}`}
    >
      {hasChildren ? (
        <button
          type="button"
          aria-label={isOpen ? LAYER_LABELS.close : LAYER_LABELS.open}
          tabIndex={-1}
          onMouseDown={keepBoardFocus}
          onClick={() => useCanvasStore.getState().toggleLayerExpanded(layer.id)}
          className="relative flex-shrink-0 text-sub before:absolute before:-inset-1.5 hover:text-ink touch:before:-inset-3.5 touch:before:-right-5"
        >
          <ToggleIcon size={16} />
        </button>
      ) : (
        <span className="w-4 flex-shrink-0" />
      )}
      <LayerIcon type={iconType} className={fade} />
      {isRenaming ? (
        <TextInput
          label={LAYER_LABELS.name}
          value={layer.name}
          isAutoFocus
          onCommit={(name) => onRename(layer.id, name)}
          onCancel={onRenameCancel}
          className="!h-6 flex-1 !px-1 touch:!h-9"
        />
      ) : (
        // 名前とボタンで分け合う幅。出すボタンは、この幅で決める（LayerRowActions）
        <span className="flex min-w-0 flex-1 items-center gap-1 touch:[container-type:inline-size]">
          <span
            onMouseOver={showFullName}
            onDoubleClick={() => onRenameStart(layer.id)}
            className={`min-w-0 flex-1 truncate pl-0.5 text-sm ${
              isSelected ? 'font-medium text-accent-ink' : 'text-ink'
            } ${fade}`}
          >
            {layer.name}
          </span>
          {!isDragged && (
            <LayerRowActions
              layer={layer}
              isSelected={isSelected}
              tabIndex={isTabStop ? 0 : -1}
              getMenu={getMenu}
              onMenuSelect={onMenuSelect}
            />
          )}
        </span>
      )}
      {!isRenaming && (
        <span
          aria-hidden="true"
          {...{ [DRAG_GRIP_ATTRIBUTE]: '' }}
          className="hidden h-11 w-9 flex-shrink-0 touch-none items-center justify-center text-sub touch:flex"
        >
          <GripIcon size={16} />
        </span>
      )}
      {drop && <DropMark {...drop} />}
      {isDropParent && (
        <span className="pointer-events-none absolute inset-0 z-10 rounded border border-accent/60" />
      )}
    </div>
  )
})

export default LayerRow

'use client'

import { useMemo, useRef } from 'react'
import Menu from '@/components/ui/Menu'
import { useLayerDrag } from '@/hooks/layers/useLayerDrag'
import { useLayerHover } from '@/hooks/layers/useLayerHover'
import { useLayerIconTypes } from '@/hooks/layers/useLayerIconTypes'
import { useLayerKeys } from '@/hooks/layers/useLayerKeys'
import { useLayerMenu } from '@/hooks/layers/useLayerMenu'
import { useLayerRename } from '@/hooks/layers/useLayerRename'
import { useLayerSelection } from '@/hooks/layers/useLayerSelection'
import { useRevealSelection } from '@/hooks/layers/useRevealSelection'
import { LAYER_LABELS, PANEL_LABELS } from '@/lib/editor/labels'
import { getLayerTree, getVisibleRows } from '@/lib/editor/layerTree'
import { useCanvasStore } from '@/lib/store'
import LayerDragGhost from './layers/LayerDragGhost'
import LayerFolderButton from './layers/LayerFolderButton'
import LayerRow from './layers/LayerRow'

// ボードにあるものの一覧。上にあるものほど、ボードでは手前に見える
export default function LayersPanel() {
  const layers = useCanvasStore((s) => s.layers)
  const outsideIds = useCanvasStore((s) => s.componentEdit?.baselineIds)
  const rows = useMemo(() => getVisibleRows(getLayerTree(layers), outsideIds), [layers, outsideIds])
  const iconTypes = useLayerIconTypes()
  const listRef = useRef<HTMLDivElement>(null)

  const { renamingId, startRenaming, endRenaming, rename } = useLayerRename(listRef)
  const { pick, handleClick } = useLayerSelection(rows)
  const { handleMouseOver, handleMouseLeave } = useLayerHover()
  const { drag, place } = useLayerDrag(listRef, rows)
  const { menu, closeMenu, runAction, getLayerMenu, handleContextMenu } =
    useLayerMenu(startRenaming)
  const { tabStopId, handleKeyDown, handleFocus, handleBlur } = useLayerKeys({
    listRef,
    rows,
    onPick: pick,
    onRename: startRenaming,
  })
  useRevealSelection(listRef)

  return (
    <div className="flex h-full flex-col">
      <div
        ref={listRef}
        // 行の操作は、書きかけの文字を確定した要素に対して行う
        onPointerDownCapture={() => useCanvasStore.getState().commitEdits()}
        onClick={handleClick}
        onContextMenu={handleContextMenu}
        onMouseOver={handleMouseOver}
        onMouseLeave={handleMouseLeave}
        onKeyDown={handleKeyDown}
        onFocus={handleFocus}
        onBlur={handleBlur}
        className="min-h-0 flex-1 touch-pan-y scroll-py-7 overflow-y-auto overscroll-contain pb-10 pt-1"
      >
        <div role="tree" aria-label={PANEL_LABELS.layers} aria-multiselectable="true">
          {rows.map(({ layer, depth, hasChildren }) => (
            <LayerRow
              key={layer.id}
              layer={layer}
              iconType={iconTypes.get(layer.objectId) ?? layer.type}
              depth={depth}
              hasChildren={hasChildren}
              isTabStop={layer.id === tabStopId}
              isRenaming={layer.id === renamingId}
              isDragged={!!drag?.item.includes(layer.id)}
              drop={place?.rowId === layer.id ? place : null}
              isDropParent={place?.parentId === layer.id && place.rowId !== layer.id}
              getMenu={getLayerMenu}
              onMenuSelect={runAction}
              onRenameStart={startRenaming}
              onRename={rename}
              onRenameCancel={endRenaming}
            />
          ))}
        </div>
        {rows.length === 0 && (
          <div className="px-2 py-8 text-center">
            <p className="text-sm text-ink">{LAYER_LABELS.empty}</p>
            <p className="mt-1 text-xs text-sub">{LAYER_LABELS.emptyHint}</p>
          </div>
        )}
      </div>
      <LayerFolderButton onAction={runAction} />
      {drag && <LayerDragGhost drag={drag} place={place} iconTypes={iconTypes} />}
      {menu && (
        <Menu
          label={LAYER_LABELS.menu}
          at={menu.at}
          groups={menu.groups}
          onSelect={runAction}
          onClose={closeMenu}
        />
      )}
    </div>
  )
}

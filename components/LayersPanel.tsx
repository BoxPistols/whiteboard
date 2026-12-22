'use client'

import { useState, useRef, useEffect, useMemo, type ComponentType, type DragEvent } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useCanvasStore } from '@/lib/store'
import type { Layer } from '@/types'
import { PANEL_LABELS } from '@/lib/editor/labels'
import {
  EyeIcon,
  EyeOffIcon,
  LockIcon,
  UnlockIcon,
  TrashIcon,
  ArrowUpIcon,
  ArrowDownIcon,
  ChevronRightIcon,
  ChevronDownIcon,
  FolderIcon,
  PlusIcon,
  XIcon,
  RectangleIcon,
  CircleIcon,
  LineIcon,
  ArrowIcon,
  TextIcon,
  PencilIcon,
  StickyIcon,
  GroupIcon,
  InstanceIcon,
  type IconProps,
} from '@/components/icons'
import { walkObjects } from '@/lib/geometry/resize'

// ドロップターゲットの型
interface DropTarget {
  layerId: string
  position: 'above' | 'below' | 'inside' // inside=グループ内にネスト
}

// レイヤーツリーアイテムのプロパティ
interface LayerTreeItemProps {
  layer: Layer
  depth: number
  isGroup: boolean
  getChildLayers: (parentId: string) => Layer[]
  getSiblingLayers: (layer: Layer) => Layer[]
  selectedLayerIds: string[]
  editingLayerId: string | null
  editingName: string
  draggedLayerId: string | null
  dropTarget: DropTarget | null
  onSelect: (layer: Layer, e: React.MouseEvent | React.KeyboardEvent) => void
  onContextMenu: (layer: Layer, e: React.MouseEvent) => void
  onToggleVisibility: (id: string) => void
  onToggleLock: (id: string) => void
  onToggleExpanded: (id: string) => void
  onRemove: (id: string) => void
  onMoveUp: (layer: Layer, e: React.MouseEvent) => void
  onMoveDown: (layer: Layer, e: React.MouseEvent) => void
  onStartEditing: (layer: Layer, e: React.MouseEvent | React.KeyboardEvent) => void
  onEditNameChange: (value: string) => void
  onFinishEditing: () => void
  onKeyDown: (e: React.KeyboardEvent) => void
  onDragStart: (e: DragEvent<HTMLDivElement>, layerId: string) => void
  onDragOver: (e: DragEvent<HTMLDivElement>, layerId: string, isGroup: boolean) => void
  onDragEnd: () => void
  onDrop: (e: DragEvent<HTMLDivElement>) => void
  isGroupLayer: (layer: Layer) => boolean
}

const LAYER_TYPE_ICONS: Record<Layer['type'], ComponentType<IconProps>> = {
  RECTANGLE: RectangleIcon,
  ELLIPSE: CircleIcon,
  LINE: LineIcon,
  ARROW: ArrowIcon,
  TEXT: TextIcon,
  VECTOR: PencilIcon,
  STICKY: StickyIcon,
  GROUP: GroupIcon,
  FRAME: FolderIcon,
  INSTANCE: InstanceIcon,
}

const HEADER_BUTTON_CLASS =
  'flex h-6 w-6 items-center justify-center rounded text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800'
const ROW_BUTTON_CLASS =
  'flex h-5 w-5 items-center justify-center rounded text-gray-600 hover:bg-gray-200 hover:text-gray-900 disabled:cursor-not-allowed disabled:opacity-30 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-gray-100'
// 行の操作ボタンは、その行を触っているときだけ見せる
const ROW_ACTION_VISIBILITY = 'hidden group-hover/row:flex group-focus-within/row:flex'

// 再帰的にレイヤーをレンダリングするコンポーネント
function LayerTreeItem({
  layer,
  depth,
  isGroup,
  getChildLayers,
  getSiblingLayers,
  selectedLayerIds,
  editingLayerId,
  editingName,
  draggedLayerId,
  dropTarget,
  onSelect,
  onContextMenu,
  onToggleVisibility,
  onToggleLock,
  onToggleExpanded,
  onRemove,
  onMoveUp,
  onMoveDown,
  onStartEditing,
  onEditNameChange,
  onFinishEditing,
  onKeyDown,
  onDragStart,
  onDragOver,
  onDragEnd,
  onDrop,
  isGroupLayer,
}: LayerTreeItemProps) {
  const children = getChildLayers(layer.id)
  const hasChildren = children.length > 0
  const isSelected = selectedLayerIds.includes(layer.id)
  const isExpanded = layer.expanded ?? true // デフォルトは展開
  const TypeIcon = LAYER_TYPE_ICONS[layer.type] ?? RectangleIcon
  const siblings = getSiblingLayers(layer)
  const siblingIndex = siblings.findIndex((l) => l.id === layer.id)
  const isFirst = siblingIndex === 0
  const isLast = siblingIndex === siblings.length - 1

  // ドロップインジケーターのスタイルを計算
  const isDropAbove = dropTarget?.layerId === layer.id && dropTarget?.position === 'above'
  const isDropBelow = dropTarget?.layerId === layer.id && dropTarget?.position === 'below'
  const isDropInside = dropTarget?.layerId === layer.id && dropTarget?.position === 'inside'

  return (
    <div>
      <div
        role="treeitem"
        aria-selected={isSelected}
        aria-label={layer.name}
        tabIndex={0}
        draggable
        onDragStart={(e) => onDragStart(e, layer.id)}
        onDragOver={(e) => onDragOver(e, layer.id, isGroup || hasChildren)}
        onDragEnd={onDragEnd}
        onDrop={onDrop}
        onClick={(e) => onSelect(layer, e)}
        onContextMenu={(e) => onContextMenu(layer, e)}
        onKeyDown={(e) => {
          // 行の中のボタンに対するキー操作は、そのボタンに任せる
          if (e.target !== e.currentTarget) return
          // Enter/Space で選択（修飾キーで複数選択も継承）、F2 で名前編集（Figma 同様）
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            onSelect(layer, e)
          } else if (e.key === 'F2') {
            e.preventDefault()
            onStartEditing(layer, e)
          }
        }}
        style={{ paddingLeft: `${depth * 12 + 6}px` }}
        className={`group/row flex min-h-[28px] items-center justify-between py-1 pr-1 rounded cursor-default ${
          isSelected
            ? 'bg-blue-100 dark:bg-blue-900/50 text-gray-900 dark:text-gray-100'
            : 'hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-900 dark:text-gray-100'
        } ${draggedLayerId === layer.id ? 'opacity-50' : ''} ${
          isDropAbove ? 'border-t-2 border-blue-500' : ''
        } ${isDropBelow ? 'border-b-2 border-blue-500' : ''} ${
          isDropInside ? 'bg-blue-100 dark:bg-blue-900/40' : ''
        }`}
      >
        <div className="flex items-center gap-1 flex-1 min-w-0">
          {/* 展開/折りたたみボタン（グループの場合のみ） */}
          {isGroup || hasChildren ? (
            <button
              onClick={(e) => {
                e.stopPropagation()
                onToggleExpanded(layer.id)
              }}
              className="flex-shrink-0 w-4 h-4 flex items-center justify-center text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
              title={isExpanded ? '折りたたむ' : '展開する'}
            >
              {isExpanded ? <ChevronDownIcon size={12} /> : <ChevronRightIcon size={12} />}
            </button>
          ) : (
            <div className="w-4 flex-shrink-0" />
          )}

          <TypeIcon
            size={13}
            className={`flex-shrink-0 ${
              isSelected
                ? 'text-blue-700 dark:text-blue-300'
                : layer.type === 'INSTANCE'
                  ? 'text-purple-600 dark:text-purple-400'
                  : 'text-gray-500 dark:text-gray-400'
            }`}
          />

          {editingLayerId === layer.id ? (
            <input
              type="text"
              value={editingName}
              onChange={(e) => onEditNameChange(e.target.value)}
              onBlur={onFinishEditing}
              onKeyDown={onKeyDown}
              autoFocus
              className="flex-1 min-w-0 px-1 py-0.5 text-xs bg-white dark:bg-gray-700 border border-blue-500 rounded text-gray-900 dark:text-gray-100"
              onClick={(e) => e.stopPropagation()}
            />
          ) : (
            <span
              className={`text-xs truncate select-none ${layer.visible ? '' : 'opacity-50'}`}
              onDoubleClick={(e) => onStartEditing(layer, e)}
              title="ダブルクリックで編集"
            >
              {layer.name}
            </span>
          )}
        </div>
        <div className="flex items-center flex-shrink-0">
          <div
            className={`${ROW_ACTION_VISIBILITY} ${isSelected ? '[@media(hover:none)]:flex' : ''}`}
          >
            <button
              onClick={(e) => onMoveUp(layer, e)}
              disabled={isFirst}
              className={ROW_BUTTON_CLASS}
              title="前面へ移動"
              aria-label={`${layer.name}を前面へ移動`}
            >
              <ArrowUpIcon size={13} />
            </button>
            <button
              onClick={(e) => onMoveDown(layer, e)}
              disabled={isLast}
              className={ROW_BUTTON_CLASS}
              title="背面へ移動"
              aria-label={`${layer.name}を背面へ移動`}
            >
              <ArrowDownIcon size={13} />
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation()
                onRemove(layer.id)
              }}
              className={ROW_BUTTON_CLASS}
              title="削除"
              aria-label={`${layer.name}を削除する`}
            >
              <TrashIcon size={13} />
            </button>
          </div>
          {/* ロック中・非表示中は、状態が分かるよう常に出しておく */}
          <div className={isSelected || layer.locked ? 'flex' : ROW_ACTION_VISIBILITY}>
            <button
              onClick={(e) => {
                e.stopPropagation()
                onToggleLock(layer.id)
              }}
              className={ROW_BUTTON_CLASS}
              title={layer.locked ? 'ロック解除' : 'ロック'}
              aria-label={layer.locked ? 'レイヤーのロックを解除する' : 'レイヤーをロックする'}
            >
              {layer.locked ? <LockIcon size={13} /> : <UnlockIcon size={13} />}
            </button>
          </div>
          <div className={isSelected || !layer.visible ? 'flex' : ROW_ACTION_VISIBILITY}>
            <button
              onClick={(e) => {
                e.stopPropagation()
                onToggleVisibility(layer.id)
              }}
              className={ROW_BUTTON_CLASS}
              title={layer.visible ? '非表示' : '表示'}
              aria-label={layer.visible ? 'レイヤーを非表示にする' : 'レイヤーを表示する'}
            >
              {layer.visible ? <EyeIcon size={13} /> : <EyeOffIcon size={13} />}
            </button>
          </div>
        </div>
      </div>

      {/* 子レイヤーを再帰的にレンダリング */}
      {hasChildren && isExpanded && (
        <div className="ml-2 border-l border-gray-300 dark:border-gray-600">
          {children.map((childLayer) => (
            <LayerTreeItem
              key={childLayer.id}
              layer={childLayer}
              depth={depth + 1}
              isGroup={isGroupLayer(childLayer)}
              getChildLayers={getChildLayers}
              getSiblingLayers={getSiblingLayers}
              selectedLayerIds={selectedLayerIds}
              editingLayerId={editingLayerId}
              editingName={editingName}
              draggedLayerId={draggedLayerId}
              dropTarget={dropTarget}
              onSelect={onSelect}
              onContextMenu={onContextMenu}
              onToggleVisibility={onToggleVisibility}
              onToggleLock={onToggleLock}
              onToggleExpanded={onToggleExpanded}
              onRemove={onRemove}
              onMoveUp={onMoveUp}
              onMoveDown={onMoveDown}
              onStartEditing={onStartEditing}
              onEditNameChange={onEditNameChange}
              onFinishEditing={onFinishEditing}
              onKeyDown={onKeyDown}
              onDragStart={onDragStart}
              onDragOver={onDragOver}
              onDragEnd={onDragEnd}
              onDrop={onDrop}
              isGroupLayer={isGroupLayer}
            />
          ))}
        </div>
      )}
    </div>
  )
}

// 右クリックメニューの項目
function ContextMenuItem({
  onClick,
  icon,
  label,
  danger,
  disabled,
}: {
  onClick: () => void
  icon?: React.ReactNode
  label: string
  danger?: boolean
  disabled?: boolean
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`w-full flex items-center gap-2 px-3 py-1.5 text-left transition-colors disabled:opacity-40 disabled:cursor-not-allowed hover:bg-gray-100 dark:hover:bg-gray-700 ${
        danger ? 'text-red-600 dark:text-red-400' : 'text-gray-900 dark:text-gray-100'
      }`}
    >
      <span className="w-3.5 flex-shrink-0 flex items-center justify-center">{icon}</span>
      <span className="truncate">{label}</span>
    </button>
  )
}

export default function LayersPanel() {
  // 使用フィールドだけを購読し、selectedObjectProps（スライダー操作）等
  // 無関係な状態変化でレイヤーツリー全体が再描画されるのを防ぐ
  const {
    layers,
    toggleLayerVisibility,
    toggleLayerLock,
    updateLayerName,
    moveLayer,
    toggleLayerExpanded,
    createFolder,
    setSelectedObjectId,
    setSelectedObjectProps,
    selectedLayerIds,
    setSelectedLayerIds,
    groupLayersIntoFolder,
    removeLayers,
    duplicateSelected,
    fabricCanvas,
    pages,
    currentPageId,
    addPage,
    removePage,
    setCurrentPage,
    updatePageNotes,
  } = useCanvasStore(
    useShallow((s) => ({
      layers: s.layers,
      toggleLayerVisibility: s.toggleLayerVisibility,
      toggleLayerLock: s.toggleLayerLock,
      updateLayerName: s.updateLayerName,
      moveLayer: s.moveLayer,
      toggleLayerExpanded: s.toggleLayerExpanded,
      createFolder: s.createFolder,
      setSelectedObjectId: s.setSelectedObjectId,
      setSelectedObjectProps: s.setSelectedObjectProps,
      selectedLayerIds: s.selectedLayerIds,
      setSelectedLayerIds: s.setSelectedLayerIds,
      groupLayersIntoFolder: s.groupLayersIntoFolder,
      removeLayers: s.removeLayers,
      duplicateSelected: s.duplicateSelected,
      fabricCanvas: s.fabricCanvas,
      pages: s.pages,
      currentPageId: s.currentPageId,
      addPage: s.addPage,
      removePage: s.removePage,
      setCurrentPage: s.setCurrentPage,
      updatePageNotes: s.updatePageNotes,
    }))
  )
  const [draggedLayerId, setDraggedLayerId] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null)
  const [editingLayerId, setEditingLayerId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState('')
  const [isMounted, setIsMounted] = useState(false)
  const dragOverRef = useRef<{ layerId: string; rect: DOMRect } | null>(null)
  // 右クリックメニュー（位置と対象レイヤー）
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; layer: Layer } | null>(
    null
  )
  // Shift範囲選択の起点
  const lastSelectedRef = useRef<string | null>(null)

  // Hydrationエラー回避（SSRとクライアントでpages.lengthが異なる）
  useEffect(() => setIsMounted(true), [])

  // 右クリックメニューを外側クリック/スクロール/Escで閉じる
  useEffect(() => {
    if (!contextMenu) return
    const close = () => setContextMenu(null)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null)
    }
    window.addEventListener('click', close)
    window.addEventListener('resize', close)
    // scrollはバブリングしないのでキャプチャ(true)で全スクロールを捕捉
    window.addEventListener('scroll', close, true)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('click', close)
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('keydown', onKey)
    }
  }, [contextMenu])

  const handleDragStart = (e: DragEvent<HTMLDivElement>, layerId: string) => {
    setDraggedLayerId(layerId)
    e.dataTransfer.effectAllowed = 'move'
  }

  const handleDragOver = (e: DragEvent<HTMLDivElement>, layerId: string, isGroup: boolean) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'

    if (layerId === draggedLayerId) return

    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const y = e.clientY - rect.top
    const height = rect.height

    let position: DropTarget['position']

    if (y < height * 0.25) {
      // 上25%: above
      position = 'above'
    } else if (y > height * 0.75) {
      // 下25%: below
      position = 'below'
    } else if (isGroup) {
      // 中央50%でグループの場合: inside
      position = 'inside'
    } else {
      // 中央50%で非グループの場合: belowにフォールバック
      position = 'below'
    }

    // 前回と同じターゲットなら更新しない
    if (dropTarget?.layerId === layerId && dropTarget?.position === position) return

    setDropTarget({ layerId, position })
    dragOverRef.current = { layerId, rect }
  }

  const handleDragEnd = () => {
    setDraggedLayerId(null)
    setDropTarget(null)
    dragOverRef.current = null
  }

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    if (!draggedLayerId || !dropTarget) {
      handleDragEnd()
      return
    }

    const { position, layerId: targetId } = dropTarget
    const targetLayer = layers.find((l) => l.id === targetId)
    if (!targetLayer) {
      handleDragEnd()
      return
    }

    if (position === 'inside') {
      // グループ内の最後に追加
      moveLayer(draggedLayerId, targetId, -1)
    } else if (position === 'above') {
      // targetの親の中で、targetの直前に挿入
      const parentId = targetLayer.parentId || null
      const siblings = getSiblingLayersByParentId(parentId)
      const targetIdx = siblings.findIndex((l) => l.id === targetId)
      moveLayer(draggedLayerId, parentId, targetIdx)
    } else {
      // below: targetの親の中で、targetの直後に挿入
      const parentId = targetLayer.parentId || null
      const siblings = getSiblingLayersByParentId(parentId)
      const targetIdx = siblings.findIndex((l) => l.id === targetId)
      moveLayer(draggedLayerId, parentId, targetIdx + 1)
    }

    handleDragEnd()
  }

  // 画面外にあるときだけ、オブジェクトが中央に来るようパン（ズームは維持）
  const panToObject = (obj: fabric.Object) => {
    if (!fabricCanvas) return
    // 親変換も含む絶対座標のバウンディングを取得
    const rect = obj.getBoundingRect(true, true)
    const objCanvasX = rect.left + rect.width / 2
    const objCanvasY = rect.top + rect.height / 2
    const vpt = fabricCanvas.viewportTransform || [1, 0, 0, 1, 0, 0]
    const zoom = vpt[0] || 1
    const screenLeft = rect.left * zoom + vpt[4]
    const screenTop = rect.top * zoom + vpt[5]
    const isOnScreen =
      screenLeft < fabricCanvas.getWidth() &&
      screenLeft + rect.width * zoom > 0 &&
      screenTop < fabricCanvas.getHeight() &&
      screenTop + rect.height * zoom > 0
    if (isOnScreen) return
    const vpCenterX = fabricCanvas.getWidth() / 2
    const vpCenterY = fabricCanvas.getHeight() / 2
    const panX = vpCenterX - objCanvasX * zoom
    const panY = vpCenterY - objCanvasY * zoom
    fabricCanvas.setViewportTransform([zoom, 0, 0, zoom, panX, panY])
    fabricCanvas.requestRenderAll()
  }

  const selectLayer = (layer: (typeof layers)[0]) => {
    // FRAMEはCanvas上にオブジェクトがないので、レイヤー選択のみ
    if (layer.type === 'FRAME') {
      setSelectedObjectId(layer.objectId)
      return
    }

    if (!fabricCanvas) return

    // グループの中（入れ子も含む）まで探す
    let found: fabric.Object | undefined
    let foundRoot: fabric.Object | undefined
    fabricCanvas.getObjects().forEach((root) =>
      walkObjects(root, (o) => {
        if (o.data?.id !== layer.objectId) return
        found = o
        foundRoot = root
      })
    )
    if (!found || !foundRoot) return
    fabricCanvas.setActiveObject(found)
    // グループ内の要素の座標は親が基準なので、画面内かどうかは最上位の要素で判断する
    panToObject(foundRoot)
    setSelectedObjectId(layer.objectId)
    fabricCanvas.requestRenderAll()
  }

  // 表示順（深さ優先・展開中のみ）のフラットなレイヤー配列。Shift範囲選択に使う
  const getVisibleFlatLayers = (): Layer[] => {
    const result: Layer[] = []
    const walk = (items: Layer[]) => {
      items.forEach((l) => {
        result.push(l)
        const kids = getChildLayers(l.id)
        if (kids.length > 0 && (l.expanded ?? true)) walk(kids)
      })
    }
    walk(rootLayers)
    return result
  }

  // クリック選択（通常=単一 / Cmd・Ctrl=トグル / Shift=範囲）
  const handleSelectLayer = (layer: Layer, e: React.MouseEvent | React.KeyboardEvent) => {
    // Cmd/Ctrl: トグル追加（パネル内の複数選択）
    if (e.metaKey || e.ctrlKey) {
      const next = selectedLayerIds.includes(layer.id)
        ? selectedLayerIds.filter((id) => id !== layer.id)
        : [...selectedLayerIds, layer.id]
      setSelectedLayerIds(next)
      lastSelectedRef.current = layer.id
      return
    }
    // Shift: 直前の起点からの範囲選択
    if (e.shiftKey && lastSelectedRef.current) {
      const flat = getVisibleFlatLayers()
      const a = flat.findIndex((l) => l.id === lastSelectedRef.current)
      const b = flat.findIndex((l) => l.id === layer.id)
      if (a !== -1 && b !== -1) {
        const [lo, hi] = a < b ? [a, b] : [b, a]
        setSelectedLayerIds(flat.slice(lo, hi + 1).map((l) => l.id))
        return
      }
    }
    // 通常クリック: 単一選択（Canvasも同期）
    lastSelectedRef.current = layer.id
    setSelectedLayerIds([layer.id])
    selectLayer(layer)
  }

  // 右クリック: 対象が未選択なら単一選択に切り替えてからメニューを開く
  const handleContextMenu = (layer: Layer, e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (!selectedLayerIds.includes(layer.id)) {
      setSelectedLayerIds([layer.id])
      lastSelectedRef.current = layer.id
      selectLayer(layer)
    }
    setContextMenu({ x: e.clientX, y: e.clientY, layer })
  }

  // 削除方針: 複数(2件以上)またはフォルダ(子あり)は確認、単一は即時
  const deleteLayerIds = (ids: string[]) => {
    if (ids.length === 0) return
    const hasFolder = ids.some((id) => {
      const l = layers.find((x) => x.id === id)
      return l ? getChildLayers(l.id).length > 0 || l.type === 'FRAME' || l.type === 'GROUP' : false
    })
    const needConfirm = ids.length >= 2 || hasFolder
    if (
      needConfirm &&
      !window.confirm(
        `${ids.length}件のレイヤーを削除しますか？${
          hasFolder ? '（フォルダ/グループ内の子レイヤーも削除されます）' : ''
        }`
      )
    ) {
      return
    }
    removeLayers(ids)
  }

  // 行のゴミ箱: 単一削除（フォルダ系のみ確認）。removeLayers経由で選択状態も一貫してクリア
  const handleRemoveSingle = (id: string) => {
    const l = layers.find((x) => x.id === id)
    const hasChildren = l ? getChildLayers(l.id).length > 0 : false
    if (hasChildren && !window.confirm('このフォルダと中の子レイヤーをすべて削除しますか？')) return
    removeLayers([id])
  }

  // 選択解除: Canvasのactiveも破棄し、ストアの選択系stateもすべてクリア
  // （FRAME選択時はfabricのselectionイベントが発火しないので明示的にクリアが必要）
  const clearSelection = () => {
    fabricCanvas?.discardActiveObject()
    fabricCanvas?.requestRenderAll()
    setSelectedLayerIds([])
    setSelectedObjectId(null)
    setSelectedObjectProps(null)
  }

  // 選択中レイヤーをフォルダにまとめる
  const handleGroupSelected = () => {
    if (selectedLayerIds.length === 0) return
    groupLayersIntoFolder(selectedLayerIds)
  }

  // コンテキストメニューの対象ID群（複数選択中ならその全体、単一なら右クリック対象）
  const getActionTargetIds = (layer: Layer): string[] =>
    selectedLayerIds.includes(layer.id) && selectedLayerIds.length > 1
      ? selectedLayerIds
      : [layer.id]

  // 同じ親内で1つ上に移動
  const moveLayerUp = (layer: (typeof layers)[0], e: React.MouseEvent) => {
    e.stopPropagation()
    const parentId = layer.parentId || null
    const siblings = getSiblingLayersByParentId(parentId)
    const currentIdx = siblings.findIndex((l) => l.id === layer.id)
    if (currentIdx <= 0) return
    moveLayer(layer.id, parentId, currentIdx - 1)
  }

  // 同じ親内で1つ下に移動
  const moveLayerDown = (layer: (typeof layers)[0], e: React.MouseEvent) => {
    e.stopPropagation()
    const parentId = layer.parentId || null
    const siblings = getSiblingLayersByParentId(parentId)
    const currentIdx = siblings.findIndex((l) => l.id === layer.id)
    if (currentIdx >= siblings.length - 1) return
    moveLayer(layer.id, parentId, currentIdx + 1)
  }

  const startEditing = (layer: (typeof layers)[0], e: React.MouseEvent | React.KeyboardEvent) => {
    e.stopPropagation()
    setEditingLayerId(layer.id)
    setEditingName(layer.name)
  }

  // 右クリックメニュー用（イベント不要版）の前面/背面移動と名前変更
  const bringForward = (layer: Layer) => {
    const parentId = layer.parentId || null
    const siblings = getSiblingLayersByParentId(parentId)
    const idx = siblings.findIndex((l) => l.id === layer.id)
    if (idx > 0) moveLayer(layer.id, parentId, idx - 1)
  }
  const sendBackward = (layer: Layer) => {
    const parentId = layer.parentId || null
    const siblings = getSiblingLayersByParentId(parentId)
    const idx = siblings.findIndex((l) => l.id === layer.id)
    if (idx >= 0 && idx < siblings.length - 1) moveLayer(layer.id, parentId, idx + 1)
  }
  const startRename = (layer: Layer) => {
    setEditingLayerId(layer.id)
    setEditingName(layer.name)
  }

  const finishEditing = () => {
    if (editingLayerId && editingName.trim()) {
      updateLayerName(editingLayerId, editingName.trim())
    }
    setEditingLayerId(null)
    setEditingName('')
  }

  const cancelEditing = () => {
    setEditingLayerId(null)
    setEditingName('')
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    // 行の選択キー操作に伝えない。日本語変換を確定する Enter でも編集を終えない
    e.stopPropagation()
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Enter') {
      finishEditing()
    } else if (e.key === 'Escape') {
      cancelEditing()
    }
  }

  // ルートレイヤー（parentIdがないもの）のみをフィルタリング
  const rootLayers = layers.filter((layer) => !layer.parentId)

  // 親ID→子レイヤー配列の索引を1回の O(n) 走査で構築。
  // これまで getChildLayers/getSiblingLayers が各アイテムごとに layers.filter (O(n)) を
  // 呼びツリー描画が O(n^2) になっていたため、Map 索引で各参照を O(1) にする。
  // ルート（親なし）は null キーに集約（空文字 parentId も `|| null` で null 扱い）。
  const childrenByParent = useMemo(() => {
    const map = new Map<string | null, Layer[]>()
    for (const layer of layers) {
      const key = layer.parentId || null
      const arr = map.get(key)
      if (arr) arr.push(layer)
      else map.set(key, [layer])
    }
    return map
  }, [layers])

  // 子レイヤーを取得するヘルパー関数（O(1) ルックアップ）
  const getChildLayers = (parentId: string): Layer[] => childrenByParent.get(parentId) ?? []

  // parentIdから同階層のレイヤーを取得（O(1) ルックアップ）
  const getSiblingLayersByParentId = (parentId: string | null): Layer[] =>
    childrenByParent.get(parentId) ?? []

  // 同じ親を持つ兄弟レイヤーを取得
  const getSiblingLayers = (layer: Layer): Layer[] =>
    childrenByParent.get(layer.parentId || null) ?? []

  // フォルダまたはグループ（子を持てるレイヤー）かどうかを判定
  const isGroupLayer = (layer: Layer): boolean => {
    return (
      layer.type === 'GROUP' ||
      layer.type === 'FRAME' ||
      Boolean(layer.children && layer.children.length > 0)
    )
  }

  const currentNotes = pages.find((p) => p.id === currentPageId)?.notes ?? ''

  const handleAddPage = () => {
    const pageNumber = pages.length + 1
    addPage(`Page ${pageNumber}`)
  }

  const handleRemovePage = (id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    if (pages.length > 1) {
      removePage(id)
    }
  }

  return (
    <div className="w-full h-full bg-white dark:bg-gray-900 flex flex-col overflow-hidden">
      {/* ページナビゲーション */}
      <div className="border-b border-gray-200 dark:border-gray-700 p-2">
        <div className="flex items-center justify-between mb-1">
          <h2 className="text-xs font-semibold text-gray-700 dark:text-gray-300">ページ</h2>
          <button
            onClick={handleAddPage}
            className={HEADER_BUTTON_CLASS}
            title="新しいページを追加"
            aria-label="新しいページを追加"
          >
            <PlusIcon size={14} />
          </button>
        </div>
        <div className="space-y-0.5 max-h-32 overflow-y-auto">
          {isMounted &&
            pages.map((page) => (
              <div key={page.id} className="relative group">
                <button
                  onClick={() => setCurrentPage(page.id)}
                  className={`w-full text-left px-2 py-1 text-xs rounded transition-colors ${
                    currentPageId === page.id
                      ? 'bg-gray-100 dark:bg-gray-800 font-medium text-gray-900 dark:text-gray-100'
                      : 'text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800/60'
                  }`}
                  aria-label={`${page.name}に切り替え`}
                >
                  {page.name}
                </button>
                {pages.length > 1 && (
                  <button
                    onClick={(e) => handleRemovePage(page.id, e)}
                    className="absolute top-0.5 right-0.5 w-5 h-5 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700 rounded opacity-0 group-hover:opacity-100 focus:opacity-100 flex items-center justify-center"
                    title="ページを削除"
                    aria-label={`${page.name}を削除`}
                  >
                    <XIcon size={12} />
                  </button>
                )}
              </div>
            ))}
        </div>
      </div>

      {/* レイヤーリスト: min-h-0 でflexアイテムを縮小可能にし、ここだけスクロールさせる */}
      <div className="flex-1 min-h-0 overflow-y-auto p-2">
        <div className="flex items-center justify-between mb-2 px-1">
          <h2 className="text-xs font-semibold text-gray-700 dark:text-gray-300">レイヤー</h2>
          <button
            onClick={() => createFolder()}
            className={HEADER_BUTTON_CLASS}
            title="空のフォルダを作成"
            aria-label="空のフォルダを作成"
          >
            <FolderIcon size={14} />
          </button>
        </div>

        {/* 選択時の一括アクションバー（単一選択なら行のボタンで足りるため出さない） */}
        {selectedLayerIds.length >= 2 && (
          <div className="flex items-center gap-1 mb-2 pl-2 pr-1 py-1 bg-gray-100 dark:bg-gray-800 rounded text-xs">
            <span className="text-gray-700 dark:text-gray-300 whitespace-nowrap">
              {selectedLayerIds.length}件選択
            </span>
            <div className="flex-1" />
            <button
              onClick={handleGroupSelected}
              className="px-1.5 py-1 text-gray-900 dark:text-gray-100 hover:bg-gray-200 dark:hover:bg-gray-700 rounded flex items-center gap-1 whitespace-nowrap"
              title="選択中のレイヤーをフォルダにまとめる"
              aria-label="選択中のレイヤーをフォルダにまとめる"
            >
              <FolderIcon size={12} />
              まとめる
            </button>
            <button
              onClick={() => deleteLayerIds(selectedLayerIds)}
              className="px-1.5 py-1 text-red-600 dark:text-red-400 hover:bg-gray-200 dark:hover:bg-gray-700 rounded flex items-center gap-1 whitespace-nowrap"
              title="選択中のレイヤーを削除"
              aria-label="選択中のレイヤーを削除"
            >
              <TrashIcon size={12} />
              削除
            </button>
            <button
              onClick={clearSelection}
              className="px-1.5 py-1 text-gray-900 dark:text-gray-100 hover:bg-gray-200 dark:hover:bg-gray-700 rounded flex items-center gap-1 whitespace-nowrap"
              title="選択を解除"
              aria-label="選択を解除"
            >
              解除
            </button>
          </div>
        )}

        {layers.length > 0 ? (
          <div className="space-y-0.5" role="tree" aria-label="レイヤー">
            {rootLayers.map((layer) => (
              <LayerTreeItem
                key={layer.id}
                layer={layer}
                depth={0}
                isGroup={isGroupLayer(layer)}
                getChildLayers={getChildLayers}
                getSiblingLayers={getSiblingLayers}
                selectedLayerIds={selectedLayerIds}
                editingLayerId={editingLayerId}
                editingName={editingName}
                draggedLayerId={draggedLayerId}
                dropTarget={dropTarget}
                onSelect={handleSelectLayer}
                onContextMenu={handleContextMenu}
                onToggleVisibility={toggleLayerVisibility}
                onToggleLock={toggleLayerLock}
                onToggleExpanded={toggleLayerExpanded}
                onRemove={handleRemoveSingle}
                onMoveUp={moveLayerUp}
                onMoveDown={moveLayerDown}
                onStartEditing={startEditing}
                onEditNameChange={setEditingName}
                onFinishEditing={finishEditing}
                onKeyDown={handleKeyDown}
                onDragStart={handleDragStart}
                onDragOver={handleDragOver}
                onDragEnd={handleDragEnd}
                onDrop={handleDrop}
                isGroupLayer={isGroupLayer}
              />
            ))}
          </div>
        ) : (
          <p className="text-gray-500 dark:text-gray-400 text-xs px-1">レイヤーがありません</p>
        )}
      </div>

      {/* ページメモセクション */}
      <details
        className="border-t border-gray-200 dark:border-gray-700 p-2"
        open={!!currentNotes}
        key={currentPageId}
      >
        <summary className="cursor-pointer text-xs font-semibold text-gray-700 dark:text-gray-300">
          {PANEL_LABELS.notes}
        </summary>
        <textarea
          value={currentNotes}
          onChange={(e) => updatePageNotes(currentPageId, e.target.value)}
          placeholder="このページに関するメモを入力..."
          rows={5}
          aria-label={PANEL_LABELS.notes}
          className="mt-1 w-full px-2 py-1 text-xs border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500 resize-vertical focus:outline-none focus:ring-1 focus:ring-blue-500"
        />
      </details>

      {/* 右クリックコンテキストメニュー */}
      {contextMenu &&
        (() => {
          const layer = contextMenu.layer
          const targetIds = getActionTargetIds(layer)
          const multiple = targetIds.length > 1
          // 操作後にメニューを閉じるラッパー
          const run = (fn: () => void) => () => {
            fn()
            setContextMenu(null)
          }
          return (
            <div
              className="fixed z-[100] min-w-[190px] py-1 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-md shadow-xl text-xs"
              style={{
                top: Math.max(0, Math.min(contextMenu.y, window.innerHeight - 320)),
                left: Math.max(0, Math.min(contextMenu.x, window.innerWidth - 200)),
              }}
              onClick={(e) => e.stopPropagation()}
              onContextMenu={(e) => e.preventDefault()}
            >
              <ContextMenuItem
                icon={<FolderIcon size={12} />}
                label={multiple ? `フォルダにまとめる (${targetIds.length})` : 'フォルダにまとめる'}
                onClick={run(() => groupLayersIntoFolder(targetIds))}
              />
              {!multiple && (
                <ContextMenuItem label="名前を変更" onClick={run(() => startRename(layer))} />
              )}
              {!multiple && layer.type !== 'FRAME' && (
                <ContextMenuItem label="複製" onClick={run(() => duplicateSelected())} />
              )}
              <div className="my-1 border-t border-gray-200 dark:border-gray-700" />
              <ContextMenuItem
                icon={layer.visible ? <EyeIcon size={12} /> : <EyeOffIcon size={12} />}
                label="表示 / 非表示を切替"
                onClick={run(() => targetIds.forEach((id) => toggleLayerVisibility(id)))}
              />
              <ContextMenuItem
                icon={layer.locked ? <LockIcon size={12} /> : <UnlockIcon size={12} />}
                label="ロック / 解除を切替"
                onClick={run(() => targetIds.forEach((id) => toggleLayerLock(id)))}
              />
              {!multiple && (
                <>
                  <div className="my-1 border-t border-gray-200 dark:border-gray-700" />
                  <ContextMenuItem
                    icon={<ArrowUpIcon size={12} />}
                    label="前面へ移動"
                    onClick={run(() => bringForward(layer))}
                  />
                  <ContextMenuItem
                    icon={<ArrowDownIcon size={12} />}
                    label="背面へ移動"
                    onClick={run(() => sendBackward(layer))}
                  />
                </>
              )}
              <div className="my-1 border-t border-gray-200 dark:border-gray-700" />
              <ContextMenuItem
                icon={<TrashIcon size={12} />}
                label={multiple ? `削除 (${targetIds.length}件)` : '削除'}
                danger
                onClick={run(() => deleteLayerIds(targetIds))}
              />
            </div>
          )
        })()}
    </div>
  )
}

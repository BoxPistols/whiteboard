'use client'

import { useCallback, useRef, useState } from 'react'
import { MoreIcon } from '@/components/icons'
import Menu from '@/components/ui/Menu'
import MenuButton from '@/components/ui/MenuButton'
import TextInput from '@/components/ui/TextInput'
import { useRenaming } from '@/hooks/useRenaming'
import { COMPONENT_DRAG_TYPE, COMPONENT_LABELS } from '@/lib/components/componentConstants'
import type { ComponentDefinition } from '@/lib/components/componentTypes'
import { focusBoard } from '@/lib/dom/focus'
import { focusMenuButton, focusNeighbor, isKeyboardFocus, MENU_BUTTON } from '@/lib/dom/focusReturn'
import { getBoardColor } from '@/lib/editor/boardTone'
import { useCanvasStore } from '@/lib/store'
import { canPlace, getComponentMenu, runComponentAction } from './componentMenu'
import { useThumbnail } from './useThumbnail'

// マウスで押した後もカードにフォーカスが残ると、続けて押した Space でもう1つ置いてしまう。
// ドラッグを始められなくなるため、押した瞬間ではなく、終わってから外す
const releaseMouseFocus = () => {
  if (!isKeyboardFocus()) focusBoard()
}

interface ComponentCardProps {
  component: ComponentDefinition
}

// 部品1つ分のカード。押すと画面の中央に、ドラッグすると落とした場所に置く
export default function ComponentCard({ component }: ComponentCardProps) {
  const { id, name, variants = [] } = component
  const picture = useThumbnail(component)
  const board = useCanvasStore(getBoardColor)
  const isPlaceable = useCanvasStore((s) => canPlace(s, id))
  const itemRef = useRef<HTMLLIElement>(null)
  const { renamingId, startRenaming, endRenaming } = useRenaming(() =>
    focusMenuButton(itemRef.current)
  )
  const [menuPoint, setMenuPoint] = useState<{ x: number; y: number } | null>(null)
  const closeMenu = useCallback(() => setMenuPoint(null), [])
  const isRenaming = renamingId === id

  const handleSelect = (action: string) => {
    const isByKeyboard = isKeyboardFocus()
    runComponentAction(component, action, {
      onRename: () => startRenaming(id),
      onRemove: () => {
        if (isByKeyboard) focusNeighbor(itemRef.current, MENU_BUTTON)
      },
    })
  }

  const rename = (next: string) => {
    const { renameComponent, flushHistory } = useCanvasStore.getState()
    endRenaming()
    if (!next.trim()) return
    renameComponent(id, next.trim())
    // 打った後すぐにカードを押して置くと、1回の取り消しで両方が戻ってしまうため、間を置かずに記録する
    flushHistory()
  }

  return (
    <li
      ref={itemRef}
      className="group/card min-w-0"
      onContextMenu={(e) => {
        // 開いたメニューの上での右クリックも、React ではカードまで届く
        if (isRenaming || !e.currentTarget.contains(e.target as Node)) return
        e.preventDefault()
        releaseMouseFocus()
        setMenuPoint({ x: e.clientX, y: e.clientY })
      }}
    >
      <button
        type="button"
        aria-label={`${name}${COMPONENT_LABELS.place}`}
        aria-disabled={!isPlaceable}
        title={isPlaceable ? COMPONENT_LABELS.insertHint : undefined}
        draggable={isPlaceable}
        onDragStart={(e) => {
          e.dataTransfer.setData(COMPONENT_DRAG_TYPE, id)
          e.dataTransfer.effectAllowed = 'copy'
        }}
        onDragEnd={releaseMouseFocus}
        // 置いたときと同じ見え方になるよう、いまのボードの色の上に載せる
        style={{ backgroundColor: board }}
        onClick={() => {
          releaseMouseFocus()
          if (isPlaceable) void useCanvasStore.getState().insertInstance(id)
        }}
        className="relative flex h-20 w-full items-center justify-center rounded-lg border border-line p-2 hover:border-sub aria-disabled:opacity-45 aria-disabled:hover:border-line"
      >
        {/* 手元で作る小さな data URL のため、next/image の最適化は要らない */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={picture} alt="" draggable={false} className="max-h-full max-w-full" />
        {variants.length > 0 && (
          <span
            title={COMPONENT_LABELS.variant}
            className="absolute left-1 top-1 min-w-5 rounded border border-line bg-raised px-1 text-center text-xs text-ink"
          >
            {variants.length + 1}
          </span>
        )}
      </button>
      {isRenaming ? (
        <div className="mt-1">
          <TextInput
            label={COMPONENT_LABELS.rename}
            value={name}
            isAutoFocus
            onCommit={rename}
            onCancel={endRenaming}
          />
        </div>
      ) : (
        <div className="relative mt-1 flex h-8 items-center touch:h-11">
          <span
            title={name}
            onDoubleClick={() => startRenaming(id)}
            className="min-w-0 flex-1 truncate text-sm group-focus-within/card:pr-7 group-hover/card:pr-7 touch:pr-8"
          >
            {name}
          </span>
          {/* ボタンの説明が長くならないよう、どの部品かは、まとまりの名前で伝える */}
          <span
            role="group"
            aria-label={name}
            className="absolute right-0 flex opacity-0 focus-within:opacity-100 group-focus-within/card:opacity-100 group-hover/card:opacity-100 has-[[aria-expanded=true]]:opacity-100 touch:opacity-100"
          >
            <MenuButton
              label={COMPONENT_LABELS.actions}
              size="sm"
              align="end"
              tipAlign="end"
              getGroups={() => getComponentMenu(component)}
              onSelect={handleSelect}
            >
              <MoreIcon size={16} />
            </MenuButton>
          </span>
        </div>
      )}
      {menuPoint && (
        <Menu
          label={COMPONENT_LABELS.actions}
          at={menuPoint}
          groups={getComponentMenu(component)}
          onSelect={handleSelect}
          onClose={closeMenu}
        />
      )}
    </li>
  )
}

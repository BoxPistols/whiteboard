import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { isInNestedFloating } from '@/lib/dom/floating'
import { isTypingTarget } from '@/lib/dom/focus'
import { isExpanded, type LayerRowData } from '@/lib/editor/layerTree'
import { isModalOpen } from '@/lib/editor/modals'
import { useCanvasStore } from '@/lib/store'
import { findRowElement, layerIdAt } from './layerElements'

export const RENAME_KEY = 'F2'

interface LayerKeysOptions {
  listRef: RefObject<HTMLElement | null>
  rows: LayerRowData[]
  // キー操作で名前を変え始めたか
  isRenamingByKey: boolean
  onPick: (id: string, e: React.KeyboardEvent) => void
  onRename: (id: string, isFromKey: boolean) => void
}

// キーだけで一覧を操作する。フォーカスは1行だけが受け取り、矢印キーで移る
export const useLayerKeys = ({
  listRef,
  rows,
  isRenamingByKey,
  onPick,
  onRename,
}: LayerKeysOptions) => {
  const [focusedId, setFocusedId] = useState<string | null>(null)
  const lastIndex = useRef(0)
  const selectedLayerIds = useCanvasStore((s) => s.selectedLayerIds)

  const indexOf = (id: string | null) => rows.findIndex((r) => r.layer.id === id)
  const focusAt = useCallback(
    (index: number) => {
      const row = rows[Math.max(0, Math.min(index, rows.length - 1))]
      if (row) findRowElement(listRef.current, row.layer.id)?.focus()
    },
    [listRef, rows]
  )

  // 消した行や閉じた入れ物の中にいたときは、同じあたりの行へ移って操作を続けられるようにする。
  // すでにほかの所へ移っているときと、行が1つも無くなったときは、後からフォーカスを奪わない
  const focusedIndex = indexOf(focusedId)
  useEffect(() => {
    if (!focusedId) return
    if (focusedIndex >= 0) lastIndex.current = focusedIndex
    else if (rows.length > 0 && document.activeElement === document.body) focusAt(lastIndex.current)
    else setFocusedId(null)
  }, [focusedId, focusedIndex, rows.length, focusAt])

  // マウスで選んだ行にはフォーカスを残さないため、名前を変えるキーは一覧の外でも受け取る
  useEffect(() => {
    const handleRenameKey = (e: KeyboardEvent) => {
      if (e.key !== RENAME_KEY || isTypingTarget(e.target) || isModalOpen()) return
      const focused = layerIdAt(document.activeElement)
      const id = focused ?? (selectedLayerIds.length === 1 ? selectedLayerIds[0] : null)
      if (!id || !rows.some((r) => r.layer.id === id)) return
      e.preventDefault()
      onRename(id, !!focused)
    }
    window.addEventListener('keydown', handleRenameKey)
    return () => window.removeEventListener('keydown', handleRenameKey)
  }, [rows, selectedLayerIds, onRename])

  const handleKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    const index = indexOf(layerIdAt(e.target))
    if (index < 0) return
    if (isTypingTarget(e.target)) {
      // 名前を変え終えたら行に戻り、続けてキーで操作できるようにする
      const isDone = ['Enter', 'Escape'].includes(e.key) && !e.nativeEvent.isComposing
      if (isRenamingByKey && isDone) focusAt(index)
      return
    }
    const { layer, depth, hasChildren } = rows[index]
    const isOpen = hasChildren && isExpanded(layer)
    const toggle = () => useCanvasStore.getState().toggleLayerExpanded(layer.id)
    const parentIndex = rows.slice(0, index).findLastIndex((r) => r.depth < depth)
    const actions: Record<string, () => void> = {
      ArrowDown: () => focusAt(index + 1),
      ArrowUp: () => focusAt(index - 1),
      ArrowRight: () => {
        if (isOpen) focusAt(index + 1)
        else if (hasChildren) toggle()
      },
      ArrowLeft: () => {
        if (isOpen) toggle()
        else if (parentIndex >= 0) focusAt(parentIndex)
      },
      Home: () => focusAt(0),
      End: () => focusAt(rows.length - 1),
      Enter: () => onPick(layer.id, e),
      ' ': () => onPick(layer.id, e),
    }
    const isOnButton = !!(e.target as Element).closest('button')
    if (!(e.key in actions) || (isOnButton && (e.key === 'Enter' || e.key === ' '))) return
    e.preventDefault()
    // 背後のボードの要素が動かないようにする
    e.stopPropagation()
    actions[e.key]()
  }

  const handleFocus = (e: React.FocusEvent) => {
    const id = layerIdAt(e.target)
    if (id) setFocusedId(id)
  }
  const handleBlur = ({ currentTarget, relatedTarget }: React.FocusEvent<HTMLElement>) => {
    // 行から開いたメニューにいる間は、閉じた後に続きから操作できるよう、元の行を覚えておく
    if (isInNestedFloating(currentTarget, relatedTarget)) return
    if (!currentTarget.contains(relatedTarget)) setFocusedId(null)
  }

  // Tab で入ったときにフォーカスを受け取る行
  const tabStopId =
    [focusedId, ...selectedLayerIds].find((id) => indexOf(id) >= 0) ?? rows[0]?.layer.id
  return { tabStopId, handleKeyDown, handleFocus, handleBlur }
}

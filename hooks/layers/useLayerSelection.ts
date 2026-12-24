import { useRef } from 'react'
import { isCommandPressed } from '@/lib/dom/platform'
import {
  getLayerTree,
  selectBetween,
  toggleSelected,
  type LayerRowData,
} from '@/lib/editor/layerTree'
import { useCanvasStore } from '@/lib/store'
import { layerIdAt, releaseFocus } from './layerElements'
import { selectFromList } from './useRevealSelection'

// 行を押して選ぶ。⌘（Ctrl）で足し引き、Shift で続けて選び、余白を押すと選択をやめる
export const useLayerSelection = (rows: LayerRowData[]) => {
  // Shift で続けて選ぶときの起点
  const anchorId = useRef<string | null>(null)

  const pick = (id: string, e: React.MouseEvent | React.KeyboardEvent) => {
    const { layers, selectedLayerIds: selected } = useCanvasStore.getState()
    const tree = getLayerTree(layers)
    if (e.shiftKey) {
      // ボードで選び直した後は、いま選ばれている行から始める
      const known = rows.map((r) => r.layer.id).filter((rowId) => selected.includes(rowId))
      const from = known.find((rowId) => rowId === anchorId.current) ?? known[0] ?? id
      anchorId.current = from
      selectFromList(selectBetween(tree, rows, from, id))
      return
    }
    anchorId.current = id
    selectFromList(isCommandPressed(e.nativeEvent) ? toggleSelected(tree, selected, id) : [id])
  }

  const handleClick = (e: React.MouseEvent<HTMLElement>) => {
    const target = e.target as Element
    // 行の中のボタンや、行から開いたメニューの上は、選ぶ操作ではない
    if (!e.currentTarget.contains(target) || target.closest('button, input')) return
    const id = layerIdAt(target)
    if (id) pick(id, e)
    else selectFromList([])
    if (e.detail > 0) releaseFocus()
  }

  return { pick, handleClick }
}

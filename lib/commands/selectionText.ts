import type { fabric } from 'fabric'
import type { Layer } from '@/types'
import { PANEL_LABELS, SELECTION_LABELS } from '../editor/labels'
import { selectedObjectsOf } from '../editor/objectProps'
import { getActiveTarget } from '../text/editingOwner'
import { getSiblings } from './selection'

// いま選んでいるものを、読み上げる文にする（「長方形 1、3個中2個目」）。順番は Tab で移る順と同じ
export const describeSelection = (canvas: fabric.Canvas, layers: Layer[]): string => {
  const active = getActiveTarget(canvas)
  if (!active) return SELECTION_LABELS.none
  const { length } = selectedObjectsOf(active)
  if (length > 1) return `${length}${PANEL_LABELS.multiple}`
  const name = layers.find((l) => l.objectId === active.data?.id)?.name ?? ''
  const siblings = getSiblings(canvas, layers, active)
  const index = siblings.indexOf(active)
  if (index < 0) return name
  const { separator, total, position } = SELECTION_LABELS
  return `${name}${separator}${siblings.length}${total}${index + 1}${position}`
}

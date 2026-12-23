import type { fabric } from 'fabric'
import { childObjectsOf } from '../canvas/objectLists'
import { isConnector } from '../connectors/connectors'
import { arrange, isShifted } from '../frames/frameLayout'
import { setFrameSize } from '../frames/boardLayout'
import { createCarrierLookup } from '../frames/marks'
import type { SceneBox } from '../geometry/absolute'
import type { Point2D } from '../geometry/linear'
import { getParentPlaneBox, refitGroupInPlace } from '../geometry/resize'
import { alignTableRows, isTableCell } from '../geometry/tableRows'
import { markDirty } from '../label/shapeLabel'

const boxOf = (obj: fabric.Object): SceneBox => {
  const { left, top, right, bottom } = getParentPlaneBox(obj)
  return { left, top, width: right - left, height: bottom - top }
}

// 部品の中のフレーム1つを、並べ方に従って並べ直す。scale は、線や文字も一緒に拡大した倍率
const arrangeFrame = (frame: fabric.Object, siblings: fabric.Object[], scale: number): boolean => {
  const { layout, members = [] } = frame.data?.frame ?? {}
  if (!layout) return false
  const byNode = new Map(siblings.map((o) => [o.data?.nodeId, o]))
  const contents = members.flatMap((nodeId) => byNode.get(nodeId) ?? [])
  const carrierOf = createCarrierLookup(contents, 'nodeId')
  const items = contents.filter((o) => o.visible !== false && !isConnector(o) && !carrierOf(o))
  if (items.length === 0) return false
  const scaled = { ...layout, gap: layout.gap * scale, padding: layout.padding * scale }
  const boxes = items.map(boxOf)
  const { shifts, ...size } = arrange(scaled, boxOf(frame), boxes)
  const move = (obj: fabric.Object, shift: Point2D | undefined) => {
    if (!shift || !isShifted(shift)) return
    obj.set({ left: (obj.left ?? 0) + shift.x, top: (obj.top ?? 0) + shift.y })
    obj.setCoords()
  }
  contents.forEach((mark) => {
    const carrier = carrierOf(mark)
    if (carrier) move(mark, shifts[items.indexOf(carrier)])
  })
  items.forEach((item, i) => move(item, shifts[i]))
  return setFrameSize(frame, size) || shifts.some(isShifted)
}

// 直下にあるフレームを並べ直す。グループの大きさは、呼び出し側で合わせる。動いたら true
export const arrangeFrames = (group: fabric.Object, scale = 1): boolean => {
  const children = childObjectsOf(group)
  return children.map((child) => arrangeFrame(child, children, scale)).some(Boolean)
}

// 中にあるフレームを並べ直し、グループの大きさも合わせる。フレームの左上は動かない。動いたら true
export const layoutGroup = (group: fabric.Object, scale = 1): boolean => {
  // 中にある部品の大きさが決まってから、外側を並べる
  const isInnerChanged = childObjectsOf(group)
    .map((child) => layoutPlaced(child, scale * (child.data?.styleScale ?? 1)))
    .some(Boolean)
  const isTableChanged = alignTableRows(childObjectsOf(group))
  const isArranged = arrangeFrames(group, scale)
  if (!isInnerChanged && !isTableChanged && !isArranged) return false
  refitGroupInPlace(group)
  markDirty(group)
  return true
}

// 置いてある部品の中を並べ直す。大きさを決めて置いたものは、伸び縮みした後の間隔から元の並びを
// 求められないため、ここでは触らない（元の部品から作り直す）
export const layoutPlaced = (obj: fabric.Object, scale = obj.data?.styleScale): boolean =>
  !obj.data?.size && layoutGroup(obj, scale)

// 並べ方を持つフレームか、表のセルが、中にあるか
export const hasLayout = (group: fabric.Object): boolean =>
  childObjectsOf(group).some(
    (child) => !!child.data?.frame?.layout || isTableCell(child) || hasLayout(child)
  )

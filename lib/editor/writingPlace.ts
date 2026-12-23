import type { fabric } from 'fabric'
import { isOverObject } from '../canvas/hitTest'
import { isInstance } from '../components/nodePaths'
import { getOutline, isInsideOutline } from '../connectors/connectorGeometry'
import { isLinearObject, type Point2D } from '../geometry/linear'
import { isOverLineLabel } from '../label/lineLabel'
import { canHaveLabel, hasLabelText, isSticky } from '../label/shapeLabel'
import { useCanvasStore } from '../store'
import { startTextEditing } from '../text/inlineEditor'
import { getLabelDistance } from '../text/textPlacement'
import { isTextObject } from '../text/textTypes'
import { getPaintedColorKeys } from './objectProps'

// 中の文字の場所が、押した所からこれより離れている図形には書かない（画面上の px）。
// 大きな四角をカードや背景として使うときに、押した所へ文字を置けるようにする
const REACH_PX = 160
// 塗りの無い図形の、縁とみなす幅（画面上の px）
const EDGE_PX = 6
// 文字のすぐ外を押しても、その文字を書き足せるようにする範囲（画面上の px）
const TEXT_MARGIN_PX = 6
const TOUCH_TEXT_MARGIN_PX = 14

// 文字を書く所。owner は選択の対象になる要素で、部品の中の文字では、その部品になる
export interface WritingPlace {
  node: fabric.Object
  owner: fabric.Object
}

export const getTextMargin = (e: Event): number =>
  'touches' in e ? TOUCH_TEXT_MARGIN_PX : TEXT_MARGIN_PX

// 塗りの無い図形。内側は、何も無い所と同じに見える
export const isHollow = (obj: fabric.Object): boolean =>
  canHaveLabel(obj) && !isLinearObject(obj) && !getPaintedColorKeys(obj).includes('fill')

export const isInsideHollow = (
  canvas: fabric.Canvas,
  obj: fabric.Object,
  point: Point2D
): boolean => {
  const edge = (obj.strokeWidth ?? 0) + EDGE_PX / canvas.getZoom()
  return isHollow(obj) && isInsideOutline(getOutline(obj), point, -edge)
}

// グループと部品は中の要素に分けて、手前から順に並べる
const flatten = (obj: fabric.Object, owner?: fabric.Object): WritingPlace[] => {
  if (obj.visible === false) return []
  if (obj.type !== 'group') return [{ node: obj, owner: owner ?? obj }]
  const children = [...(obj as fabric.Group).getObjects()].reverse()
  return children.flatMap((child) => flatten(child, owner ?? (isInstance(obj) ? obj : undefined)))
}

const findUnder = (canvas: fabric.Canvas, point: Point2D, margin: number): WritingPlace[] => {
  const { layers, componentEdit } = useCanvasStore.getState()
  const locked = new Set(layers.filter((l) => l.locked).map((l) => l.objectId))
  const excluded = new Set([...locked, ...(componentEdit?.baselineIds ?? [])])
  const isUnder = (obj: fabric.Object) =>
    isTextObject(obj) || obj.type === 'group'
      ? isInsideOutline(getOutline(obj), point, margin)
      : isOverObject(canvas, obj, point)
  return [...canvas.getObjects()]
    .reverse()
    .filter((o) => !o.excludeFromExport && !excluded.has(o.data?.id ?? '') && isUnder(o))
    .flatMap((o) => flatten(o))
    .filter(({ node, owner }) => !locked.has(owner.data?.id ?? '') && isUnder(node))
}

const isOnText = ({ node }: WritingPlace, point: Point2D): boolean => {
  if (isTextObject(node)) return true
  if (isLinearObject(node)) return isOverLineLabel(node, point)
  return hasLabelText(node) && getLabelDistance(node, point) === 0
}

// グループと部品の中では、すでに文字のある図形にだけ書く
const canWriteIn = (canvas: fabric.Canvas, { node }: WritingPlace, point: Point2D): boolean => {
  if (isSticky(node)) return true
  if (!canHaveLabel(node) || (node.group && !hasLabelText(node))) return false
  return getLabelDistance(node, point) * canvas.getZoom() <= REACH_PX
}

const areaOf = ({ node }: WritingPlace): number => {
  const { halfWidth, halfHeight } = getOutline(node)
  return halfWidth * halfHeight
}

// 押した所で書き足せる文字や、文字を書ける図形を探す。
// 文字の上ならその文字、ほかは押した所を囲むいちばん小さい図形。文字のすぐ外（margin、画面上の px）は、文字の上とみなす
export const findWritingPlace = (
  canvas: fabric.Canvas,
  point: Point2D,
  margin = 0
): WritingPlace | null => {
  const shapes: WritingPlace[] = []
  for (const place of findUnder(canvas, point, margin / canvas.getZoom())) {
    if (isOnText(place, point)) return place
    if (isLinearObject(place.node) || place.node.type === 'path') continue
    shapes.push(place)
    // 塗った図形や画像より下は、隠れて見えない
    if (!isHollow(place.node)) break
  }
  const [smallest] = shapes.sort((a, b) => areaOf(a) - areaOf(b))
  return smallest && canWriteIn(canvas, smallest, point) ? smallest : null
}

// 見つけた所で書き始める。グループの中にあれば、グループを開いてから書く
export const startWritingIn = (
  canvas: fabric.Canvas,
  { node, owner }: WritingPlace,
  isSelectAll = true
): boolean => {
  const id = owner.data?.id
  if (!id || !useCanvasStore.getState().revealObject(id)) return false
  return startTextEditing(canvas, node, {
    instance: owner === node ? undefined : owner,
    isSelectAll,
  })
}

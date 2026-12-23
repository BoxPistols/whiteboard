import { fabric } from 'fabric'
import {
  getLinearEndpoints,
  getLinearLength,
  isArrowObject,
  isLinearObject,
  setLinearEndpoints,
  setLinearLength,
  type Point2D,
} from './linear'
import { fitFrameBox, shiftInFrame, type Box } from './frameFit'
import { setPolygonSize } from './polygon'
import { fitLabel, setLabel } from '../label/shapeLabel'
import { fitTextWidth } from '../text/textObject'
import { dashFor } from '../editor/dash'

// Figma と同じく「リサイズ」と「拡大縮小」を分ける。
// - resize: 形だけを変え、線幅・角丸・矢じり・文字サイズは保つ
// - scale : それらも含めてすべて比例で拡大縮小する（K ツール）
export type ResizeMode = 'resize' | 'scale'

type NodeKind = 'rect' | 'ellipse' | 'polygon' | 'linear' | 'text' | 'textbox' | 'group' | 'generic'

interface Size {
  width: number
  height: number
}

// 変形開始時の形状。ドラッグ中は毎フレームここから計算し直すため、誤差が蓄積しない
export interface GeometrySnapshot {
  obj: fabric.Object
  kind: NodeKind
  center: Point2D
  outer: Size
  box: Box
  angle: number
  scaleX: number
  scaleY: number
  strokeWidth: number
  fontSize: number
  rx: number
  ry: number
  headScale: number
  labelFontSize: number
  endpoints?: [Point2D, Point2D]
  children: GeometrySnapshot[]
  // 文字を囲む図形
  containerIndex: number
  // 中身を自動で並べているフレーム（部品の中だけにある）。フレーム自身は自分を指す
  frameIndex: number
}

const MIN_SIZE = 1
const CENTERED_TOLERANCE = 0.06
const ZERO: Point2D = { x: 0, y: 0 }

interface ObjectInternals {
  _getTransformedDimensions: () => Point2D
}

export const getOuterSize = (obj: fabric.Object): Size => {
  const d = (obj as unknown as ObjectInternals)._getTransformedDimensions()
  return { width: d.x, height: d.y }
}

const kindOf = (obj: fabric.Object): NodeKind => {
  if (isLinearObject(obj)) return 'linear'
  switch (obj.type) {
    case 'rect':
      return 'rect'
    case 'ellipse':
      return 'ellipse'
    case 'polygon':
      return 'polygon'
    case 'i-text':
    case 'text':
      return 'text'
    case 'textbox':
      return 'textbox'
    case 'group':
    case 'activeSelection':
      return 'group'
    default:
      return 'generic'
  }
}

const childrenOf = (obj: fabric.Object): fabric.Object[] => (obj as fabric.Group).getObjects()

// 親と同じ座標系での外接矩形（回転込み）
export const getParentPlaneBox = (obj: fabric.Object): Box => {
  const { width, height } = getOuterSize(obj)
  const c = obj.getCenterPoint()
  const rad = ((obj.angle ?? 0) * Math.PI) / 180
  const cos = Math.abs(Math.cos(rad))
  const sin = Math.abs(Math.sin(rad))
  const hw = (width * cos + height * sin) / 2
  const hh = (width * sin + height * cos) / 2
  return { left: c.x - hw, top: c.y - hh, right: c.x + hw, bottom: c.y + hh }
}

const boxArea = (b: Box) => (b.right - b.left) * (b.bottom - b.top)
const boxContains = (outer: Box, inner: Box) =>
  inner.left >= outer.left - 1 &&
  inner.right <= outer.right + 1 &&
  inner.top >= outer.top - 1 &&
  inner.bottom <= outer.bottom + 1

export const captureGeometry = (obj: fabric.Object): GeometrySnapshot => {
  const kind = kindOf(obj)
  const shape = obj as fabric.Rect & fabric.Textbox
  const children = kind === 'group' ? childrenOf(obj).map(captureGeometry) : []
  // 文字は、それを囲む最小の図形（ボタンの背景など）を基準に配置を保つ
  children.forEach((child) => {
    if (child.kind !== 'text' && child.kind !== 'textbox') return
    let best = -1
    children.forEach((candidate, i) => {
      if (
        !['rect', 'ellipse', 'polygon', 'generic'].includes(candidate.kind) ||
        candidate.angle % 360
      )
        return
      if (!boxContains(candidate.box, child.box)) return
      if (best < 0 || boxArea(candidate.box) < boxArea(children[best].box)) best = i
    })
    child.containerIndex = best
  })
  children.forEach(({ obj: { data } }, i) => {
    if (!data?.frame?.layout) return
    const members = new Set(data.frame.members)
    const items = children.filter((c) => members.has(c.obj.data?.nodeId ?? ''))
    if (items.length === 0) return
    ;[children[i], ...items].forEach((c) => (c.frameIndex = i))
  })
  const center = obj.getCenterPoint()
  return {
    obj,
    kind,
    center: { x: center.x, y: center.y },
    outer: getOuterSize(obj),
    box: getParentPlaneBox(obj),
    angle: obj.angle ?? 0,
    scaleX: obj.scaleX ?? 1,
    scaleY: obj.scaleY ?? 1,
    strokeWidth: obj.strokeWidth ?? 0,
    fontSize: shape.fontSize ?? 0,
    rx: shape.rx ?? 0,
    ry: shape.ry ?? 0,
    headScale: obj.data?.headScale ?? 1,
    labelFontSize: obj.data?.label?.fontSize ?? 0,
    endpoints: kind === 'linear' ? getLinearEndpoints(obj) : undefined,
    children,
    containerIndex: -1,
    frameIndex: -1,
  }
}

// 端または中央からの距離を保ったまま、伸縮後の位置を求める（Figma の constraints 相当を自動推定）
const pinWithin = (
  start: number,
  end: number,
  containerStart: number,
  containerEnd: number,
  nextStart: number,
  nextEnd: number,
  size: number
): number => {
  const before = start - containerStart
  const after = containerEnd - end
  const isCentered =
    Math.abs(before - after) <= (containerEnd - containerStart) * CENTERED_TOLERANCE
  if (isCentered) return (nextStart + nextEnd) / 2
  return before < after ? nextStart + before + size / 2 : nextEnd - after - size / 2
}

const setCenter = (obj: fabric.Object, p: Point2D) =>
  obj.setPositionByOrigin(new fabric.Point(p.x, p.y), 'center', 'center')

// 子の外接矩形にグループ寸法を合わせる。ズレた分のオフセット（グループ局所座標）を返す
export const refitGroup = (group: fabric.Object): Point2D => {
  const children = childrenOf(group)
  if (children.length === 0) return ZERO
  const boxes = children.map(getParentPlaneBox)
  const left = Math.min(...boxes.map((b) => b.left))
  const top = Math.min(...boxes.map((b) => b.top))
  const right = Math.max(...boxes.map((b) => b.right))
  const bottom = Math.max(...boxes.map((b) => b.bottom))
  const offset = { x: (left + right) / 2, y: (top + bottom) / 2 }
  children.forEach((child) => {
    child.set({ left: (child.left ?? 0) - offset.x, top: (child.top ?? 0) - offset.y })
    child.setCoords()
  })
  group.set({ width: right - left, height: bottom - top, scaleX: 1, scaleY: 1 })
  group.dirty = true
  return offset
}

// グループの見た目の位置を動かさずに寸法だけ合わせ直す
export const refitGroupInPlace = (group: fabric.Object): void => {
  const center = group.getCenterPoint()
  const offset = refitGroup(group)
  setCenter(group, offsetFrom(center, offset, group))
  group.setCoords()
}

const offsetFrom = (center: Point2D, offset: Point2D, obj: fabric.Object): Point2D => {
  const rad = ((obj.angle ?? 0) * Math.PI) / 180
  const x = offset.x * (obj.flipX ? -1 : 1)
  const y = offset.y * (obj.flipY ? -1 : 1)
  return {
    x: center.x + x * Math.cos(rad) - y * Math.sin(rad),
    y: center.y + x * Math.sin(rad) + y * Math.cos(rad),
  }
}

// 図形の中の文字を、変形後の大きさに合わせる。手で決めた高さは、文字が減ったときに戻る高さになる
const applyLabel = (snap: GeometrySnapshot, ay: number, styleScale: number): void => {
  const { obj } = snap
  const { data } = obj
  if (!data || (!data.label && data.minHeight === undefined)) return
  const isHeightKept = ay === 1 && styleScale === 1
  obj.data = {
    ...data,
    minHeight: isHeightKept ? data.minHeight : (obj.height ?? 0) * Math.abs(obj.scaleY ?? 1),
    ...(data.label && { label: { ...data.label, fontSize: snap.labelFontSize * styleScale } }),
  }
  fitLabel(obj)
}

// 線の太さ・矢じり・線の上の文字の大きさを変える
const scaleLineStyle = (snap: GeometrySnapshot, styleScale: number): void => {
  const { obj } = snap
  const label = obj.data?.label
  if (obj.data) obj.data.headScale = snap.headScale * styleScale
  if (label) setLabel(obj, { fontSize: snap.labelFontSize * styleScale })
  setLineWidth(obj, snap.strokeWidth * styleScale)
}

// オブジェクト自身の軸に沿って (ax, ay) 倍の寸法にする。styleScale は線幅・文字などの倍率
const applyOwnAxes = (
  snap: GeometrySnapshot,
  ax: number,
  ay: number,
  styleScale: number
): Point2D => {
  const { obj, kind } = snap
  const strokeWidth = snap.strokeWidth * styleScale
  const width = Math.max(MIN_SIZE, snap.outer.width * ax - strokeWidth)
  const height = Math.max(MIN_SIZE, snap.outer.height * ay - strokeWidth)
  switch (kind) {
    case 'rect':
      ;(obj as fabric.Rect).set({
        width,
        height,
        strokeWidth,
        scaleX: 1,
        scaleY: 1,
        rx: snap.rx * styleScale,
        ry: snap.ry * styleScale,
      })
      break
    case 'ellipse':
      ;(obj as fabric.Ellipse).set({
        rx: width / 2,
        ry: height / 2,
        strokeWidth,
        scaleX: 1,
        scaleY: 1,
      })
      break
    case 'polygon':
      setPolygonSize(obj, width, height)
      obj.set({ strokeWidth })
      break
    case 'text':
      ;(obj as fabric.IText).set({
        fontSize: Math.max(MIN_SIZE, snap.fontSize * snap.scaleY * styleScale),
        scaleX: 1,
        scaleY: 1,
      })
      break
    case 'textbox':
      ;(obj as fabric.Textbox).set({
        fontSize: Math.max(MIN_SIZE, snap.fontSize * snap.scaleY * styleScale),
        width,
        scaleX: 1,
        scaleY: 1,
      })
      // 幅を変えたら、文字に合わせて幅が伸びる状態は終わりにする
      if (obj.data?.isAutoWidth && ax !== styleScale) {
        obj.data = { ...obj.data, isAutoWidth: false }
      }
      fitTextWidth(obj)
      break
    case 'group': {
      snap.children.forEach((child) =>
        applyInGroup(child, snap, ax * snap.scaleX, ay * snap.scaleY, styleScale)
      )
      const offset = refitGroup(obj)
      obj.setCoords()
      return offset
    }
    default:
      // 画像・フリーハンド・旧データの円。寸法を持ち替えられないので拡大率を使い、線幅だけ保つ
      obj.set({
        scaleX: snap.scaleX * ax,
        scaleY: snap.scaleY * ay,
        strokeWidth,
        ...(snap.strokeWidth > 0 && { strokeUniform: true }),
      })
  }
  if (obj.data?.isDashed) obj.set({ strokeDashArray: dashFor(strokeWidth) })
  applyLabel(snap, ay, styleScale)
  obj.dirty = true
  return ZERO
}

const setLineWidth = (obj: fabric.Object, strokeWidth: number): void => {
  obj.set({
    strokeWidth,
    ...(obj.data?.isDashed && { strokeDashArray: dashFor(strokeWidth) }),
  })
}

// 中身を自動で並べているフレームと、その中身。大きさを保って並べたままにする
const applyInFrame = (
  child: GeometrySnapshot,
  frame: GeometrySnapshot,
  parent: GeometrySnapshot,
  sx: number,
  sy: number
): void => {
  const layout = frame.obj.data?.frame?.layout
  if (!layout) return
  const boxes = parent.children
    .filter((c) => c !== frame && parent.children[c.frameIndex] === frame)
    .map((c) => c.box)
  const next = fitFrameBox(frame.box, boxes, sx, sy)
  if (child === frame) {
    const [ax, ay] = [
      (next.right - next.left) / frame.outer.width,
      (next.bottom - next.top) / frame.outer.height,
    ]
    applyOwnAxes(child, ax, ay, 1)
    setCenter(child.obj, { x: (next.left + next.right) / 2, y: (next.top + next.bottom) / 2 })
  } else {
    const { x, y } = shiftInFrame(layout, frame.box, next)
    applyOwnAxes(child, 1, 1, 1)
    setCenter(child.obj, { x: child.center.x + x, y: child.center.y + y })
  }
  child.obj.setCoords()
}

const applyInGroup = (
  child: GeometrySnapshot,
  parent: GeometrySnapshot,
  sx: number,
  sy: number,
  styleScale: number
): void => {
  const { obj } = child
  const frame = parent.children[child.frameIndex]
  if (frame && styleScale === 1) {
    applyInFrame(child, frame, parent, sx, sy)
    return
  }
  if (child.kind === 'linear' && child.endpoints) {
    scaleLineStyle(child, styleScale)
    const [a, b] = child.endpoints
    setLinearEndpoints(obj, { x: a.x * sx, y: a.y * sy }, { x: b.x * sx, y: b.y * sy })
    return
  }

  // 回転している子は歪ませず、自身の軸方向の伸び率に置き換える
  const rad = (child.angle * Math.PI) / 180
  const ax = Math.hypot(sx * Math.cos(rad), sy * Math.sin(rad))
  const ay = Math.hypot(sx * Math.sin(rad), sy * Math.cos(rad))
  const center = { x: child.center.x * sx, y: child.center.y * sy }
  const container = parent.children[child.containerIndex]

  if (container && styleScale === 1 && child.angle % 360 === 0) {
    const cw = container.outer.width * sx
    const ch = container.outer.height * sy
    const next: Box = {
      left: container.center.x * sx - cw / 2,
      right: container.center.x * sx + cw / 2,
      top: container.center.y * sy - ch / 2,
      bottom: container.center.y * sy + ch / 2,
    }
    // 折り返しテキストは左右の余白を保って幅を伸縮する
    const padding = container.outer.width - child.outer.width
    const ownAx =
      child.kind === 'textbox' ? Math.max(MIN_SIZE, cw - padding) / child.outer.width : 1
    applyOwnAxes(child, ownAx, 1, 1)
    const size = getOuterSize(obj)
    const { box } = child
    const cb = container.box
    setCenter(obj, {
      x: pinWithin(box.left, box.right, cb.left, cb.right, next.left, next.right, size.width),
      y: pinWithin(box.top, box.bottom, cb.top, cb.bottom, next.top, next.bottom, size.height),
    })
  } else {
    const offset = applyOwnAxes(child, ax, ay, styleScale)
    setCenter(obj, offsetFrom(center, offset, obj))
  }
  obj.setCoords()
}

// スナップショットを基準に (fx, fy) 倍へ変形する。anchor（原点名）側の位置は動かない
export const applyResize = (
  snap: GeometrySnapshot,
  fx: number,
  fy: number,
  mode: ResizeMode,
  anchor: { point: Point2D; originX: string; originY: string }
): void => {
  const { obj } = snap
  // 単体の文字は常に比例。横や縦だけ伸びて字形が崩れることを防ぐ
  // （折り返す文字の幅だけを変えるときは、fabric が幅を直接書き換えるためここを通らない）
  const isText = snap.kind === 'text' || (snap.kind === 'textbox' && fx === fy)
  const uniform = mode === 'scale' || isText
  const factor = Math.max(Math.abs(fx), 0.001)
  const factorY = uniform ? factor : Math.max(Math.abs(fy), 0.001)
  if (snap.kind === 'linear' && snap.endpoints) {
    if (mode === 'scale') scaleLineStyle(snap, factor)
    const [a, b] = snap.endpoints
    setLinearEndpoints(obj, a, b)
    setLinearLength(obj, Math.hypot(b.x - a.x, b.y - a.y) * factor)
  } else {
    applyOwnAxes(snap, factor, factorY, uniform ? factor : 1)
  }
  obj.setPositionByOrigin(
    new fabric.Point(anchor.point.x, anchor.point.y),
    anchor.originX,
    anchor.originY
  )
  obj.dirty = true
  obj.setCoords()
}

// 線の太さの上限。図形では、線が内側を埋めきるまで
const maxStrokeWidth = ({ kind, outer }: GeometrySnapshot): number =>
  kind === 'rect' || kind === 'ellipse' || kind === 'polygon'
    ? Math.max(0, Math.min(outer.width, outer.height) - MIN_SIZE)
    : Infinity

// 線の太さを変える。見えている大きさと位置は変えない（太らせる分は、図形の内側で吸収する）
export const setStrokeWidth = (obj: fabric.Object, strokeWidth: number): void => {
  const center = obj.getCenterPoint()
  if (isLinearObject(obj)) setLineWidth(obj, strokeWidth)
  else {
    const snapshot = captureGeometry(obj)
    const width = Math.min(strokeWidth, maxStrokeWidth(snapshot))
    applyOwnAxes({ ...snapshot, strokeWidth: width }, 1, 1, 1)
  }
  setCenter(obj, center)
  obj.setCoords()
}

// パネルに出す寸法（見えている大きさ。線/矢印は長さ）
export const getObjectSize = (obj: fabric.Object): Size =>
  isLinearObject(obj) ? { width: getLinearLength(obj), height: 0 } : getOuterSize(obj)

// パネルなどから寸法を数値指定する。左上（回転時は左上角）を固定する
export const resizeObjectTo = (
  obj: fabric.Object,
  target: Partial<Size>,
  lockAspect = false
): void => {
  if (isLinearObject(obj)) {
    if (target.width) setLinearLength(obj, target.width)
    return
  }
  const snap = captureGeometry(obj)
  const ratio = (next: number | undefined, current: number) =>
    next === undefined || current <= 0 ? undefined : next / current
  const fx = ratio(target.width, snap.outer.width)
  const fy = ratio(target.height, snap.outer.height)
  const isUniform = lockAspect || snap.kind === 'text'
  const point = obj.translateToOriginPoint(obj.getCenterPoint(), 'left', 'top')
  applyResize(
    snap,
    fx ?? (isUniform ? (fy ?? 1) : 1),
    fy ?? (isUniform ? (fx ?? 1) : 1),
    'resize',
    { point, originX: 'left', originY: 'top' }
  )
}

// 自身と子孫を順に訪れる
export const walkObjects = (obj: fabric.Object, visit: (o: fabric.Object) => void): void => {
  visit(obj)
  if (obj.type === 'group') childrenOf(obj).forEach((child) => walkObjects(child, visit))
}

export { isArrowObject }

import { fabric } from 'fabric'
import {
  boxContainsBox,
  boxContainsPoint,
  boxesOverlap,
  boxOfPoints,
  cornersOfBox,
  createSceneMapper,
  getSceneCorners,
  toParentPoint,
  type SceneBox,
} from '../geometry/absolute'
import {
  getLinearPoints,
  isElbow,
  isLinearObject,
  rotate,
  setLinearEndpoints,
  type Point2D,
} from '../geometry/linear'
import { getParentPlaneBox } from '../geometry/resize'
import {
  clipToOutline,
  fromRelative,
  getOutline,
  getSidePoint,
  isInsideOutline,
  nearestOnOutline,
  type Outline,
} from './connectorGeometry'
import type { ConnectorEnd, ConnectorEnds } from './connectorTypes'
import {
  chooseElbow,
  DIRECTIONS,
  endsInAllDirections,
  reachOf,
  routeElbow,
  VECTORS,
  type Direction,
  type ElbowEnd,
  type Obstacle,
} from './elbowRoute'

export interface ConnectedTargets {
  start: fabric.Object | null
  end: fabric.Object | null
}

export interface ConnectedRoute {
  // 線の left/top と同じ座標系での、道筋
  points: Point2D[]
  start: Direction
  end: Direction
}

// 縁からこれだけの間は、縁の上とみなす
const ON_EDGE = 1
const FAR = 100_000

const nearestDirection = (v: Point2D): Direction =>
  [...DIRECTIONS].sort(
    (a, b) => VECTORS[b].x * v.x + VECTORS[b].y * v.y - (VECTORS[a].x * v.x + VECTORS[a].y * v.y)
  )[0]

// 線の傾きに合わせた座標。グループや図形と一緒に回しても、縦と横だけで折れる形を保つ
const createPlane = (obj: fabric.Object) => {
  const { angle } = fabric.util.qrDecompose(obj.calcTransformMatrix() as number[]) as {
    angle: number
  }
  return {
    angle,
    toPlane: (p: Point2D) => rotate(p, -angle),
    toScene: (p: Point2D) => rotate(p, angle),
  }
}
type Plane = ReturnType<typeof createPlane>

interface Side {
  ends: ElbowEnd[]
  box: Obstacle
}

// 離した点につないだ端。縁の上なら、図形の外へ向かう向きだけから出る
const describePoint = (
  outline: Outline,
  point: Point2D,
  box: SceneBox,
  { toPlane, toScene }: Plane
): Side => {
  const at = toPlane(point)
  const ends = endsInAllDirections(at)
  const edge = nearestOnOutline(outline, point)
  if (Math.hypot(edge.x - point.x, edge.y - point.y) > ON_EDGE) return { ends, box: null }
  const outward = ends.filter(({ direction }) => {
    const { x, y } = VECTORS[direction]
    const next = toScene({ x: at.x + x * ON_EDGE * 2, y: at.y + y * ON_EDGE * 2 })
    return !isInsideOutline(outline, next)
  })
  return { ends: outward, box }
}

// 端の、置ける場所と出ていける向き
const describeEnd = (
  end: ConnectorEnd | undefined,
  target: fabric.Object | null,
  free: Point2D,
  gap: number,
  plane: Plane
): Side => {
  const { angle, toPlane, toScene } = plane
  if (!end || !target) return { ends: endsInAllDirections(toPlane(free)), box: null }
  const outline = getOutline(target)
  const box = boxOfPoints(getSceneCorners(target).map(toPlane))
  if (end.side) {
    const direction = nearestDirection(rotate(VECTORS[end.side], outline.angle - angle))
    return { ends: [{ point: toPlane(getSidePoint(outline, end.side, gap)), direction }], box }
  }
  if (end.at) {
    return describePoint(outline, fromRelative(outline, end.at), box, plane)
  }
  const center = toPlane(outline.center)
  const ends = DIRECTIONS.map((direction) => {
    const { x, y } = VECTORS[direction]
    const aim = toScene({ x: center.x + x * FAR, y: center.y + y * FAR })
    return { point: toPlane(clipToOutline(outline, aim, gap)), direction }
  })
  return { ends, box }
}

const siblingsOf = (obj: fabric.Object, targets: ConnectedTargets): fabric.Object[] => {
  if (obj.group) return (obj.group as fabric.Group).getObjects()
  return (obj.canvas ?? targets.start?.canvas ?? targets.end?.canvas)?.getObjects() ?? []
}

// なるべく横切りたくない、ほかの要素の範囲。道筋が届く範囲 reach の中だけを調べる。端の下に敷いてあるもの（カードなど）は、横切るしかない
export const getOtherBoxes = (
  obj: fabric.Object,
  from: Point2D,
  to: Point2D,
  targets: ConnectedTargets = { start: null, end: null },
  reach: SceneBox = reachOf([boxOfPoints([from, to])])
): SceneBox[] => {
  const own = [targets.start, targets.end].flatMap((target) =>
    target ? [boxOfPoints(getSceneCorners(target).map((p) => toParentPoint(obj, p)))] : []
  )
  return siblingsOf(obj, targets).flatMap((other) => {
    if (other === obj || other === targets.start || other === targets.end) return []
    if (other.visible === false || other.excludeFromExport || isLinearObject(other)) return []
    const { left, top, right, bottom } = getParentPlaneBox(other)
    const box = { left, top, width: right - left, height: bottom - top }
    if (!boxesOverlap(box, reach)) return []
    const isUnder = [from, to].some((p) => boxContainsPoint(box, p))
    return isUnder || own.some((target) => boxContainsBox(box, target)) ? [] : [box]
  })
}

// 自身より先に描いた（奥にある）線の通り道。互いによけ合うと道筋が定まらないため、奥の線を優先する
const getLinesBelow = (
  obj: fabric.Object,
  targets: ConnectedTargets,
  reach: SceneBox
): Point2D[][] => {
  const siblings = siblingsOf(obj, targets)
  const index = siblings.indexOf(obj)
  return siblings
    .slice(0, index < 0 ? siblings.length : index)
    .filter((other) => other.visible !== false && isLinearObject(other))
    .map(getLinearPoints)
    .filter((points) => boxesOverlap(boxOfPoints(points), reach))
}

// 線の両端を、引いている位置に合わせる
export const stretchLine = (obj: fabric.Object, start: Point2D, end: Point2D): void =>
  setLinearEndpoints(obj, start, end, isElbow(obj) ? getOtherBoxes(obj, start, end) : undefined)

const SAME_POINT = 0.01
const isSameLine = (a: Point2D[], b: Point2D[]): boolean =>
  a.length === b.length && a.every((p, i) => Math.hypot(p.x - b[i].x, p.y - b[i].y) < SAME_POINT)

// 前に道筋を求めたときの条件。描画のたびに呼ばれるため、変わっていなければ求め直さない
const solved = new WeakMap<fabric.Object, { key: string; points?: Point2D[] }>()

// つながった相手の、いまの位置に合わせた道筋。変わらなければ null。
// 端の向きは、相手が動いたときだけ選び直す（関係の無い要素を動かしても、形を変えないため）
export const rerouteElbow = (
  obj: fabric.Object,
  ends: ConnectorEnds,
  targets: ConnectedTargets,
  gaps: { start: number; end: number }
): ConnectedRoute | null => {
  const plane = createPlane(obj)
  const current = getLinearPoints(obj)
  const scene = createSceneMapper(obj)
  const start = describeEnd(ends.start, targets.start, scene(current[0]), gaps.start, plane)
  const end = describeEnd(
    ends.end,
    targets.end,
    scene(current[current.length - 1]),
    gaps.end,
    plane
  )
  const { elbow } = obj.data ?? {}
  const key = JSON.stringify([start, end])
  const previous = solved.get(obj)
  if (previous?.key === key && previous.points === elbow?.points) return null

  const toParent = (points: Point2D[]) => points.map((p) => toParentPoint(obj, plane.toScene(p)))
  const from = start.ends.find(({ direction }) => direction === elbow?.start)
  const to = end.ends.find(({ direction }) => direction === elbow?.end)
  if (from && to && isSameLine(toParent(routeElbow(from, to, start.box, end.box)), current)) {
    solved.set(obj, { key, points: elbow?.points })
    return null
  }
  const places = [start, end].flatMap(({ ends: exits, box }) => [
    boxOfPoints(exits.map(({ point }) => point)),
    ...(box ? [box] : []),
  ])
  const reach = boxOfPoints(toParent(cornersOfBox(reachOf(places))))
  const others = getOtherBoxes(obj, current[0], current[current.length - 1], targets, reach)
  const planeBoxes = others.map((box) =>
    boxOfPoints(cornersOfBox(box).map((p) => plane.toPlane(scene(p))))
  )
  const lines = getLinesBelow(obj, targets, reach).map((points) =>
    points.map((p) => plane.toPlane(scene(p)))
  )
  const surroundings = { boxes: planeBoxes, lines }
  const route = chooseElbow(start.ends, end.ends, start.box, end.box, surroundings)
  return { ...route, points: toParent(route.points) }
}

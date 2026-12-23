import type { fabric } from 'fabric'
import { childObjectsOf } from '../canvas/objectLists'
import {
  getLinearEndpoints,
  getLinearPoints,
  isArrowObject,
  isElbow,
  isLinearObject,
  setLinearEndpoints,
  setLinearPoints,
  type Point2D,
} from '../geometry/linear'
import { toParentPoint, toScenePoint } from '../geometry/absolute'
import { internalsOf } from '../canvas/internals'
import { parentGroupOf, refitAncestors } from '../groups/containers'
import { getClosedFrames, getOpenGroupIds } from '../groups/groupEditing'
import { rerouteElbow, type ConnectedTargets } from './elbowConnector'
import type { ConnectorEnd, ConnectorEnds } from './connectorTypes'
import { isTextObject } from '../text/textTypes'
import {
  clipToOutline,
  fromRelative,
  getOutline,
  getSidePoint,
  isInsideOutline,
  nearestOnOutline,
  toRelative,
  type Outline,
} from './connectorGeometry'

// 矢じりの先と図形の間に空ける距離
const HEAD_GAP = 4
const MOVE_EPSILON = 0.01

export const isConnector = (obj: fabric.Object): boolean =>
  isLinearObject(obj) && !!(obj.data?.connect?.start || obj.data?.connect?.end)

// 線・矢印・フリーハンド以外は、端をつなぐ相手にできる
export const canConnectTo = (obj: fabric.Object): boolean =>
  !!obj.data?.id &&
  obj.visible !== false &&
  !isLinearObject(obj) &&
  obj.type !== 'path' &&
  obj.type !== 'activeSelection' &&
  !obj.excludeFromExport &&
  !(isTextObject(obj) && !obj.text)

const isAncestor = (group: fabric.Object, obj: fabric.Object): boolean =>
  !!obj.group && (obj.group === group || isAncestor(group, obj.group))

const findNodeIn = (group: fabric.Object, nodeId: string): fabric.Object | null => {
  for (const child of childObjectsOf(group)) {
    if (child.data?.nodeId === nodeId || child.data?.id === nodeId) return child
    const nested = findNodeIn(child, nodeId)
    if (nested) return nested
  }
  return null
}

export type TargetIndex = Map<string, fabric.Object>

// 要素IDから要素を引く索引。グループの中も含める
export const indexTargets = (canvas: fabric.StaticCanvas): TargetIndex => {
  const index: TargetIndex = new Map()
  const visit = (obj: fabric.Object) => {
    if (obj.data?.id) index.set(obj.data.id, obj)
    childObjectsOf(obj).forEach(visit)
  }
  canvas.getObjects().forEach(visit)
  return index
}

// 線に近いグループから外側へ順に探す。同じ部品をいくつもまとめると、中の nodeId がどれも同じになり、
// 外側から探すと、別の部品の図形につながってしまう
const findNearest = (obj: fabric.Object, nodeId: string): fabric.Object | null => {
  let group = obj.group
  while (group?.type === 'group') {
    const found = findNodeIn(group, nodeId)
    if (found) return found
    group = group.group
  }
  return null
}

// 部品の中の線は、同じ部品の中の要素（nodeId）を先に探す
const resolveTarget = (
  obj: fabric.Object,
  end: ConnectorEnd | undefined,
  index: TargetIndex
): fabric.Object | null => {
  if (!end) return null
  const target = findNearest(obj, end.id) ?? index.get(end.id)
  // 自分を囲むグループを相手にすると、線が枠を広げ、広がった枠が線を動かして、止まらなくなる
  return target && !isAncestor(target, obj) ? target : null
}

export const getSceneEndpoints = (obj: fabric.Object): [Point2D, Point2D] => {
  const [a, b] = getLinearEndpoints(obj)
  return [toScenePoint(obj, a), toScenePoint(obj, b)]
}

// 線の通り道（ボードの座標）
export const getScenePoints = (obj: fabric.Object): Point2D[] =>
  getLinearPoints(obj).map((p) => toScenePoint(obj, p))

export const setSceneEndpoints = (obj: fabric.Object, start: Point2D, end: Point2D): void =>
  setLinearEndpoints(obj, toParentPoint(obj, start), toParentPoint(obj, end))

const distance = (a: Point2D, b: Point2D) => Math.hypot(a.x - b.x, a.y - b.y)

// 相手の上で、つなぐ場所が決まっている端の位置。離した点につないだ端は、縁から離さない
const fixedPoint = (o: Outline, end: ConnectorEnd | undefined, gap = 0): Point2D | null => {
  if (end?.at) return fromRelative(o, end.at)
  return end?.side ? getSidePoint(o, end.side, gap) : null
}

// つながっている相手の現在の位置から、両端の座標を求める
export const routeEndpoints = (
  ends: ConnectorEnds,
  free: [Point2D, Point2D],
  targets: ConnectedTargets,
  heads: { start: boolean; end: boolean }
): [Point2D, Point2D] => {
  const from = targets.start && getOutline(targets.start)
  const to = targets.end && getOutline(targets.end)
  const aimStart = from ? (fixedPoint(from, ends.start) ?? from.center) : free[0]
  const aimEnd = to ? (fixedPoint(to, ends.end) ?? to.center) : free[1]
  const startGap = heads.start ? HEAD_GAP : 0
  const endGap = heads.end ? HEAD_GAP : 0
  const start = from
    ? (fixedPoint(from, ends.start, startGap) ?? clipToOutline(from, aimEnd, startGap))
    : free[0]
  const end = to
    ? (fixedPoint(to, ends.end, endGap) ?? clipToOutline(to, aimStart, endGap))
    : free[1]
  // 図形どうしが重なっていて輪郭の間に線を引けないときは、狙う点どうしを結ぶ
  const isReversed =
    (end.x - start.x) * (aimEnd.x - aimStart.x) + (end.y - start.y) * (aimEnd.y - aimStart.y) <= 0
  const isOverlapping =
    (from && !ends.start?.at && isInsideOutline(from, aimEnd)) ||
    (to && !ends.end?.at && isInsideOutline(to, aimStart))
  return isReversed || isOverlapping ? [aimStart, aimEnd] : [start, end]
}

export const headsOf = (obj: fabric.Object): { start: boolean; end: boolean } => ({
  start: isArrowObject(obj) && obj.data?.heads === 'both',
  end: isArrowObject(obj) && obj.data?.heads !== 'none',
})

// つながった端から伸びる線の、向きの基準になる点。場所を決めていない端は、相手の中心から伸びる
export const getAimPoint = (
  line: fabric.Object,
  which: keyof ConnectorEnds,
  { target, end }: { target: fabric.Object; end: ConnectorEnd }
): Point2D => {
  const outline = getOutline(target)
  return fixedPoint(outline, end, headsOf(line)[which] ? HEAD_GAP : 0) ?? outline.center
}

const redrawStraight = (
  obj: fabric.Object,
  ends: ConnectorEnds,
  targets: ConnectedTargets
): boolean => {
  const current = getSceneEndpoints(obj)
  const next = routeEndpoints(ends, current, targets, headsOf(obj))
  if (distance(current[0], next[0]) < MOVE_EPSILON && distance(current[1], next[1]) < MOVE_EPSILON)
    return false
  setSceneEndpoints(obj, ...next)
  return true
}

const redrawElbow = (
  obj: fabric.Object,
  ends: ConnectorEnds,
  targets: ConnectedTargets
): boolean => {
  const heads = headsOf(obj)
  const gaps = { start: heads.start ? HEAD_GAP : 0, end: heads.end ? HEAD_GAP : 0 }
  const route = rerouteElbow(obj, ends, targets, gaps)
  if (!route) return false
  setLinearPoints(obj, route.points, route)
  return true
}

// 線・矢印を、つながっている相手の現在位置に合わせて引き直す。変化があれば true
export const rerouteConnector = (obj: fabric.Object, index: TargetIndex): boolean => {
  const ends = obj.data?.connect
  if (!ends) return false
  const targets = {
    start: resolveTarget(obj, ends.start, index),
    end: resolveTarget(obj, ends.end, index),
  }
  if (!targets.start && !targets.end) return false
  if (!(isElbow(obj) ? redrawElbow(obj, ends, targets) : redrawStraight(obj, ends, targets))) {
    return false
  }
  let parent = obj.group
  while (parent) {
    parent.dirty = true
    parent = parent.group
  }
  return true
}

// 直下とグループ内の、つながっている線をすべて集める
export const collectConnectors = (canvas: fabric.StaticCanvas): fabric.Object[] => {
  const found: fabric.Object[] = []
  const visit = (obj: fabric.Object) => {
    if (isConnector(obj)) found.push(obj)
    childObjectsOf(obj).forEach(visit)
  }
  canvas.getObjects?.().forEach(visit)
  return found
}

// 中を編集しているグループは、キャンバスに無い。つながっている線があれば、閉じたときの枠を代わりにする
const addOpenGroups = (
  canvas: fabric.StaticCanvas,
  index: TargetIndex,
  connectors: fabric.Object[]
): void => {
  const missing = new Set(getOpenGroupIds(canvas).filter((id) => !index.has(id)))
  const isMissing = (end?: ConnectorEnd) => !!end && missing.has(end.id)
  const isNeeded = connectors.some(
    ({ data }) => isMissing(data?.connect?.start) || isMissing(data?.connect?.end)
  )
  if (isNeeded) getClosedFrames(canvas).forEach((frame) => index.set(frame.data?.id ?? '', frame))
}

// 枠を合わせ直した図形につながる線を、さらに引き直す回数の上限
const MAX_PASSES = 3

// 中の線が動いて、枠が合わなくなったグループ
const looseGroups = new WeakMap<fabric.StaticCanvas, Set<fabric.Object>>()

// つかんで動かしている間に枠を合わせると、つかんだ所からずれていくため、離すまで待つ
const isGrabbed = (canvas: fabric.StaticCanvas, group: fabric.Object): boolean => {
  const grabbed = internalsOf(canvas)._currentTransform?.target
  return !!grabbed && (grabbed === group || isAncestor(grabbed, group))
}

// 中の線がはみ出したグループの枠を合わせる。合わせたものがあれば true
const refitLooseGroups = (canvas: fabric.StaticCanvas): boolean => {
  const groups = looseGroups.get(canvas) ?? new Set()
  const ready = [...groups].filter((group) => !isGrabbed(canvas, group))
  ready.forEach((group) => {
    groups.delete(group)
    refitAncestors(group)
  })
  return ready.length > 0
}

const reroutePass = (canvas: fabric.StaticCanvas, connectors: fabric.Object[]): boolean => {
  const index = indexTargets(canvas)
  addOpenGroups(canvas, index, connectors)
  const moved = connectors.filter((obj) => rerouteConnector(obj, index))
  const groups = moved.flatMap((obj) => parentGroupOf(obj) ?? [])
  if (groups.length > 0) {
    looseGroups.set(canvas, new Set([...(looseGroups.get(canvas) ?? []), ...groups]))
  }
  return moved.length > 0
}

export const rerouteAll = (canvas: fabric.StaticCanvas): boolean => {
  const connectors = collectConnectors(canvas)
  if (connectors.length === 0) return false
  let isMoved = false
  for (let pass = 0; pass < MAX_PASSES; pass += 1) {
    if (reroutePass(canvas, connectors)) isMoved = true
    if (!refitLooseGroups(canvas)) break
  }
  return isMoved
}

// 複製・コンポーネント化で要素IDが変わったとき、接続先も付け替える。相手が無い端は外す
export const remapConnectorEnds = (
  ends: ConnectorEnds,
  ids: Map<string, string>
): ConnectorEnds | undefined => {
  const remap = (end: ConnectorEnd | undefined) => {
    const id = end && ids.get(end.id)
    return end && id ? { ...end, id } : undefined
  }
  const start = remap(ends.start)
  const end = remap(ends.end)
  return start || end ? { ...(start && { start }), ...(end && { end }) } : undefined
}

// 片方の端のつながりを変える。end が無ければ、その端を自由にする
export const setConnectorEnd = (
  obj: fabric.Object,
  which: keyof ConnectorEnds,
  end: ConnectorEnd | undefined
): void => {
  const { connect: ends = {}, ...data } = obj.data ?? {}
  const { [which]: _replaced, ...rest } = ends
  const connect: ConnectorEnds = { ...rest, ...(end && { [which]: end }) }
  obj.data = { ...data, ...((connect.start || connect.end) && { connect }) }
}

// 線を、つながっている相手から切り離す。見た目の位置は変わらない
export const disconnect = (obj: fabric.Object): void => {
  if (!obj.data?.connect) return
  const { connect: _connect, ...data } = obj.data
  obj.data = data
}

interface Successor {
  id: string
  obj?: fabric.Object
}

// 端のつなぎ先を替える。離した点につないだ端は、線の端がいまの場所に残るよう、新しい相手の上で測り直す
const moveEnd = (end: ConnectorEnd, { id, obj }: Successor, point: Point2D): ConnectorEnd => {
  const { at, ...rest } = end
  if (!at || !obj) return { ...end, id }
  const outline = getOutline(obj)
  const isOnNext = isInsideOutline(outline, point, MOVE_EPSILON)
  return { ...rest, id, ...(isOnNext && { at: toRelative(outline, point) }) }
}

// from につながっている端を、findNext が返す相手に付け替える。相手が無ければつながりを外す。
// 両端が同じ要素になる線は、その要素の上を横切るだけになるため、つながりを外してその場に残す
const relinkEnds = (
  canvas: fabric.StaticCanvas,
  from: Set<string>,
  findNext: (point: Point2D) => Successor | undefined
): void => {
  const isFrom = (end?: ConnectorEnd) => !!end && from.has(end.id)
  collectConnectors(canvas).forEach((obj) => {
    const { connect: ends, ...data } = obj.data ?? {}
    if (!isFrom(ends?.start) && !isFrom(ends?.end)) return
    const points = getSceneEndpoints(obj)
    const [start, end] = [ends?.start, ends?.end].map((side, i) => {
      if (!side || !isFrom(side)) return side
      const next = findNext(points[i])
      return next && moveEnd(side, next, points[i])
    })
    const isLoop = !!start && start.id === end?.id
    const connect = { ...(start && { start }), ...(end && { end }) }
    obj.data = { ...data, ...((start || end) && !isLoop && { connect }) }
  })
}

// 要素が別の要素に置き換わったとき、外からつながっている線を付け替える。to が無ければつながりを外す
export const relinkConnectors = (
  canvas: fabric.StaticCanvas,
  from: Set<string>,
  to?: string
): void => {
  const next = to ? { id: to, obj: indexTargets(canvas).get(to) } : undefined
  relinkEnds(canvas, from, () => next)
}

// グループを解いたとき、グループにつながっていた線を、線の端にいちばん近い中の図形へ付け替える
export const relinkToNearest = (
  canvas: fabric.StaticCanvas,
  from: string,
  items: fabric.Object[]
): void => {
  const outlines = [...items]
    .reverse()
    .filter(canConnectTo)
    .map((obj) => ({ obj, outline: getOutline(obj) }))
  relinkEnds(canvas, new Set([from]), (point) => {
    const [nearest] = outlines
      .map(({ obj, outline }) => ({
        obj,
        away: isInsideOutline(outline, point)
          ? 0
          : distance(point, nearestOnOutline(outline, point)),
      }))
      .sort((a, b) => a.away - b.away)
    const id = nearest?.obj.data?.id
    return id ? { id, obj: nearest.obj } : undefined
  })
}

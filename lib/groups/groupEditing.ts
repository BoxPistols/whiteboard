import { fabric } from 'fabric'
import { groupInternalsOf, internalsOf } from '../canvas/internals'
import { setDimmer } from '../canvas/renderHooks'
import { boxCenter, boxOfPoints, getSceneCorners } from '../geometry/absolute'
import type { Point2D } from '../geometry/linear'
import { refitGroupInPlace } from '../geometry/resize'

// グループの中を編集している間、子をキャンバス直下に並べておくための控え
interface GroupSession {
  group: fabric.Group
  // 開く前からあった、グループの外の要素。これ以外（開いた後に足したものも）はグループの中身とみなす
  outside: Set<fabric.Object>
}

const LAYOUT_PROPS = [
  'left',
  'top',
  'angle',
  'scaleX',
  'scaleY',
  'skewX',
  'skewY',
  'flipX',
  'flipY',
] as const

const sessions = new WeakMap<fabric.StaticCanvas, GroupSession[]>()
// 部品の編集中に、対象から外す要素。履歴の復元で要素が作り直されるため、ID で控える
const outsideIds = new WeakMap<fabric.StaticCanvas, Set<string>>()

const stackOf = (canvas: fabric.StaticCanvas): GroupSession[] => sessions.get(canvas) ?? []

const currentSession = (canvas: fabric.StaticCanvas): GroupSession | undefined =>
  stackOf(canvas)[stackOf(canvas).length - 1]

// 外側から順に、開いているグループの要素ID
export const getOpenGroupIds = (canvas: fabric.StaticCanvas): string[] =>
  stackOf(canvas).flatMap((s) => s.group.data?.id ?? [])

// いま操作できる要素か。グループや部品の中を編集している間は、その中身だけが対象になる
export const isInOpenGroup = (canvas: fabric.StaticCanvas, obj: fabric.Object): boolean =>
  !currentSession(canvas)?.outside.has(obj) && !outsideIds.get(canvas)?.has(obj.data?.id ?? '')

const membersOf = (objects: fabric.Object[], session: GroupSession): fabric.Object[] =>
  objects.filter((o) => !session.outside.has(o) && !o.excludeFromExport)

export const getGroupMembers = (canvas: fabric.StaticCanvas): fabric.Object[] => {
  const session = currentSession(canvas)
  return session ? membersOf(canvas.getObjects(), session) : []
}

// 開いている、いちばん外側のグループの中身（その中でさらに開いているグループの分も含む）
export const getOpenContents = (canvas: fabric.StaticCanvas): fabric.Object[] => {
  const [outermost] = stackOf(canvas)
  return outermost ? membersOf(canvas.getObjects(), outermost) : []
}

// 開いている、いちばん外側のグループ。開いている間は、ボードには中身しか無い
export const getOutermostGroup = (canvas: fabric.StaticCanvas): fabric.Group | undefined =>
  stackOf(canvas)[0]?.group

// グループか部品の中を編集していて、中身がボードに直接並んでいるか
export const isEditingInside = (canvas: fabric.StaticCanvas): boolean =>
  !!currentSession(canvas) || outsideIds.has(canvas)

const updateScope = (canvas: fabric.StaticCanvas): void => {
  setDimmer(canvas, isEditingInside(canvas) ? (obj) => !isInOpenGroup(canvas, obj) : null)
}

// 部品の編集中、ほかの要素を薄く見せて触れないようにする（null で元に戻す）
export const setOutsideIds = (canvas: fabric.StaticCanvas, ids: string[] | null): void => {
  if (ids) outsideIds.set(canvas, new Set(ids))
  else outsideIds.delete(canvas)
  updateScope(canvas)
}

// 絶対座標の要素を、見た目を変えずにグループの子へ戻す
const attach = (group: fabric.Group, members: fabric.Object[]): void => {
  const inverse = fabric.util.invertTransform(group.calcTransformMatrix() as number[])
  members.forEach((member) => {
    const matrix = fabric.util.multiplyTransformMatrices(
      inverse,
      member.calcTransformMatrix() as number[]
    )
    delete member.group
    fabric.util.applyTransformToObject(member, matrix)
    member.group = group
  })
  groupInternalsOf(group)._objects = members
  refitGroupInPlace(group)
  group.dirty = true
}

// グループを開き、子をキャンバス直下に置いて直接編集できるようにする
export const openGroup = (canvas: fabric.Canvas, group: fabric.Group): fabric.Object[] => {
  const index = canvas.getObjects().indexOf(group)
  if (index < 0) return []
  canvas.discardActiveObject()
  canvas.remove(group)
  const children = [...group.getObjects()]
  groupInternalsOf(group)._restoreObjectsState()
  groupInternalsOf(group)._objects = []
  // 拡大率は子の側へ移したので、入れ物には位置と傾きだけを残す
  group.set({ scaleX: 1, scaleY: 1, skewX: 0, skewY: 0 })
  sessions.set(canvas, [...stackOf(canvas), { group, outside: new Set(canvas.getObjects()) }])
  children.forEach((child, i) => canvas.insertAt(child, index + i, false))
  updateScope(canvas)
  return children
}

// いちばん内側のグループを閉じて組み直す。中身が無くなっていたら group は null
export const closeGroup = (
  canvas: fabric.Canvas
): { id: string | undefined; group: fabric.Group | null } | null => {
  const session = currentSession(canvas)
  if (!session) return null
  const { group } = session
  canvas.discardActiveObject()
  const members = membersOf(canvas.getObjects(), session)
  sessions.set(canvas, stackOf(canvas).slice(0, -1))
  updateScope(canvas)
  if (members.length === 0) return { id: group.data?.id, group: null }
  // 中身のあった所へ戻す（重なり順を変えたり、描き足したりしていることがある）
  const index = canvas.getObjects().indexOf(members[0])
  canvas.remove(...members)
  attach(group, members)
  canvas.insertAt(group, index, false)
  return { id: group.data?.id, group }
}

// 開いている状態を破棄する（キャンバスの中身を丸ごと読み込み直すとき）
export const dropGroupSessions = (canvas: fabric.StaticCanvas): void => {
  sessions.delete(canvas)
  updateScope(canvas)
}

const captureLayout = (group: fabric.Group, members: fabric.Object[]): (() => void) => {
  const objects = groupInternalsOf(group)._objects
  const { width, height } = group
  const saved = [group, ...members].map((obj) => ({
    obj,
    parent: obj.group,
    layout: Object.fromEntries(LAYOUT_PROPS.map((key) => [key, obj[key]])),
  }))
  return () => {
    groupInternalsOf(group)._objects = objects
    group.set({ width, height })
    saved.forEach(({ obj, parent, layout }) => {
      if (parent) obj.group = parent
      else delete obj.group
      Object.assign(obj, layout)
      obj.dirty = true
      obj.setCoords()
    })
  }
}

// 開いているグループを、いったん閉じた形にして処理を行う（保存・履歴の書き出し用）。
// イベントを出さずに同期で元へ戻すため、編集中の状態や選択には影響しない
export const withClosedGroups = <T>(canvas: fabric.StaticCanvas, run: () => T): T => {
  const stack = stackOf(canvas)
  if (stack.length === 0) return run()
  const internals = internalsOf(canvas)
  const original = internals._objects
  const restores: (() => void)[] = []
  let objects = original
  ;[...stack].reverse().forEach((session) => {
    const members = membersOf(objects, session)
    const inside = new Set(members)
    const rest = objects.filter((o) => !inside.has(o))
    if (members.length === 0) {
      objects = rest
      return
    }
    const at = objects.slice(0, objects.indexOf(members[0])).filter((o) => !inside.has(o)).length
    restores.push(captureLayout(session.group, members))
    attach(session.group, members)
    objects = [...rest.slice(0, at), session.group, ...rest.slice(at)]
  })
  internals._objects = objects
  try {
    return run()
  } finally {
    internals._objects = original
    restores.reverse().forEach((restore) => restore())
  }
}

// 閉じたときのグループと同じ位置・大きさ・傾きの枠
const frameAround = (group: fabric.Group, members: fabric.Object[]): fabric.Object => {
  const matrix = group.calcTransformMatrix() as number[]
  const inverse = fabric.util.invertTransform(matrix)
  const transform = ({ x, y }: Point2D, by: number[]) =>
    fabric.util.transformPoint(new fabric.Point(x, y), by)
  const box = boxOfPoints(members.flatMap(getSceneCorners).map((p) => transform(p, inverse)))
  const { width, height } = box
  const frame = new fabric.Rect({ width, height, strokeWidth: 0, data: { id: group.data?.id } })
  fabric.util.applyTransformToObject(frame, matrix)
  frame.setPositionByOrigin(transform(boxCenter(box), matrix), 'center', 'center')
  return frame
}

// 開いているグループを閉じたときの枠。中を編集している間も、グループにつながった線を合わせるために使う。
// 描くたびに呼ばれるため、実際に閉じて測ることはせず、中身の四隅から求める
export const getClosedFrames = (canvas: fabric.StaticCanvas): fabric.Object[] => {
  const frames: fabric.Object[] = []
  let contents = canvas.getObjects()
  ;[...stackOf(canvas)].reverse().forEach((session) => {
    const members = membersOf(contents, session)
    // 中身をすべて消したグループは、閉じると無くなる
    if (members.length === 0) return
    const frame = frameAround(session.group, members)
    const inside = new Set(members)
    contents = [...contents.filter((o) => !inside.has(o)), frame]
    frames.push(frame)
  })
  return frames
}

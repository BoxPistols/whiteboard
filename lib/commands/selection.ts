import type { fabric } from 'fabric'
import type { Layer } from '@/types'
import { cancelPointerAction, isPointerActionActive, isPointerHeld } from '../canvas/pointerAction'
import { isInstance } from '../components/nodePaths'
import { focusBoard } from '../dom/focus'
import { isKeyboardFocus } from '../dom/focusReturn'
import { getFrameMembers, isFrame } from '../frames/frames'
import { getSceneBox, getSceneCenter } from '../geometry/absolute'
import { isInOpenGroup } from '../groups/groupEditing'
import { selectObjects } from '../editor/objectGraph'
import { openTarget } from '../editor/openTarget'
import { revealBox } from '../editor/reveal'
import { forgetSelectionOrder } from '../editor/selectionOrder'
import { insertStarter, isStarterTool } from '../editor/starters'
import type { CommandContext } from './commandTypes'

const layerOf = (layers: Layer[], obj: fabric.Object | null): Layer | undefined =>
  layers.find((l) => l.objectId === obj?.data?.id)

const parentFrameOf = (
  canvas: fabric.Canvas,
  layers: Layer[],
  obj: fabric.Object | null
): fabric.Object | undefined => {
  const parent = layers.find((l) => l.id === layerOf(layers, obj)?.parentId)
  if (parent?.type !== 'SECTION') return undefined
  return canvas.getObjects().find((o) => o.data?.id === parent.objectId)
}

// フレームの中にある要素の ID
const getFramedIds = (layers: Layer[]): Set<string | undefined> => {
  const frameIds = new Set(layers.filter((l) => l.type === 'SECTION').map((l) => l.id))
  return new Set(
    layers.filter((l) => l.parentId && frameIds.has(l.parentId)).map((l) => l.objectId)
  )
}

const isSelectable = (canvas: fabric.Canvas, obj: fabric.Object): boolean =>
  obj.visible !== false && !!obj.selectable && !!obj.evented && isInOpenGroup(canvas, obj)

const show = (canvas: fabric.Canvas, objects: fabric.Object[]): void => {
  selectObjects(canvas, objects)
  if (objects.length > 0) revealBox(canvas, getSceneBox(objects[0]))
  canvas.requestRenderAll()
}

// 同じ階層にある要素を、奥から順に返す（グループやフレームの中にいるときは、その中だけ）
export const getSiblings = (
  canvas: fabric.Canvas,
  layers: Layer[],
  active: fabric.Object | null
): fabric.Object[] => {
  const candidates = canvas.getObjects().filter((o) => isSelectable(canvas, o))
  const frame = parentFrameOf(canvas, layers, active)
  if (frame) {
    const members = new Set(getFrameMembers(canvas, layers, frame))
    return candidates.filter((o) => members.has(o))
  }
  const framedIds = getFramedIds(layers)
  return candidates.filter((o) => !framedIds.has(o.data?.id))
}

export const selectAll = ({ canvas, state }: CommandContext): void => {
  forgetSelectionOrder(canvas)
  selectObjects(canvas, getSiblings(canvas, state.layers, null))
}

// Tab で次、Shift+Tab で前の要素を選ぶ
export const selectSibling = (
  { canvas, state, active }: CommandContext,
  direction: 1 | -1
): void => {
  const siblings = getSiblings(canvas, state.layers, active)
  if (siblings.length === 0) return
  const index = active ? siblings.indexOf(active) : -1
  const next =
    index < 0
      ? siblings[direction > 0 ? 0 : siblings.length - 1]
      : siblings[(index + direction + siblings.length) % siblings.length]
  show(canvas, [next])
}

export const canOpenSelection = ({ state, active }: CommandContext): boolean =>
  active ? active.type !== 'activeSelection' : isStarterTool(state.selectedTool)

// Enter で中へ入る。フレームは中身を選び、グループは中の要素を選び、図形は文字を書き始める。
// 何も選ばずに描く道具を持っているときは、中央に1つ置く（マウスが無くても描けるようにする）
export const openSelection = ({ canvas, state, active }: CommandContext): void => {
  if (!active) {
    if (isStarterTool(state.selectedTool)) insertStarter(canvas, state.selectedTool)
    return
  }
  if (isFrame(active)) {
    show(
      canvas,
      getFrameMembers(canvas, state.layers, active).filter((o) => isSelectable(canvas, o))
    )
    return
  }
  if (active.type === 'group' && !isInstance(active)) {
    const children = state.enterGroup(active).filter((o) => o.selectable)
    show(canvas, children.slice(-1))
    return
  }
  openTarget(canvas, active, getSceneCenter(active))
}

// Shift+Enter で外へ出る。グループの中ならグループを、フレームの中ならフレームを選ぶ
export const closeSelection = ({ canvas, state, active }: CommandContext): void => {
  if (state.openGroupIds.length > 0) {
    state.exitGroup({ select: true })
    return
  }
  const frame = parentFrameOf(canvas, state.layers, active)
  if (frame) show(canvas, [frame])
}

export const canCloseSelection = ({ canvas, state, active }: CommandContext): boolean =>
  state.openGroupIds.length > 0 || !!parentFrameOf(canvas, state.layers, active)

// Esc は、いま進めていることを1段ずつやめる
export const escape = ({ canvas, state, active }: CommandContext): void => {
  if (isPointerHeld(canvas) || isPointerActionActive(canvas)) cancelPointerAction(canvas)
  // パネルや上のバーへキーで移っていたら、選択を残したままボードへ戻る
  else if (isKeyboardFocus()) focusBoard()
  else if (state.selectedTool !== 'select') state.setSelectedTool('select')
  else if (state.scaleMode) state.setScaleMode(false)
  else if (state.openGroupIds.length > 0) state.exitGroup({ select: true })
  else if (active) canvas.discardActiveObject()
  // 空のフォルダなど、一覧でだけ選んでいるもの
  else state.setSelectedLayerIds([])
  canvas.requestRenderAll()
}

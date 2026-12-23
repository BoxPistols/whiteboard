import type { fabric } from 'fabric'
import { boxContainsPoint, getSceneBox, getSceneCenter } from '../geometry/absolute'
import { markDirty, pickReadableTextColor } from '../label/shapeLabel'
import { isTextObject } from '../text/textTypes'

// 利用者が選んだ色は変えず、既定の白・黒だけを対象にする
const DEFAULT_COLORS = new Set(['#000000', '#000', 'black', '#ffffff', '#fff', 'white'])
const SURFACE_TYPES = new Set(['rect', 'ellipse', 'circle', 'polygon'])

// 描く順に並べた要素。グループや部品は、中身に開く
const flatten = (objects: fabric.Object[]): fabric.Object[] =>
  objects.flatMap((obj) =>
    obj.type === 'group' ? flatten((obj as fabric.Group).getObjects()) : [obj]
  )

const isShown = (obj: fabric.Object | undefined): boolean =>
  !obj || (obj.visible !== false && isShown(obj.group))

const isSurface = (obj: fabric.Object): boolean =>
  SURFACE_TYPES.has(obj.type ?? '') &&
  typeof obj.fill === 'string' &&
  obj.fill !== '' &&
  obj.fill !== 'transparent' &&
  isShown(obj)

const hasDefaultColor = (obj: fabric.Object): boolean => {
  const { fill, data } = obj
  if (!isTextObject(obj) || typeof fill !== 'string') return false
  // トークンの色は、トークンの値に任せる
  if (data?.tokenRefs?.fill || data?.tokenRefs?.textFill) return false
  return DEFAULT_COLORS.has(fill.trim().toLowerCase())
}

// 既定色の文字を、すぐ後ろの色に合わせて読みやすい白か黒にする。変わったものがあれば true
export const adjustDefaultTextColors = (
  canvas: fabric.StaticCanvas,
  background: string
): boolean => {
  const painted = flatten(canvas.getObjects())
  let isChanged = false
  painted.forEach((obj, index) => {
    if (!hasDefaultColor(obj)) return
    const center = getSceneCenter(obj)
    const surface = painted
      .slice(0, index)
      .reverse()
      .find((o) => isSurface(o) && boxContainsPoint(getSceneBox(o), center))
    const fill = pickReadableTextColor(surface?.fill, background)
    if (String(obj.fill).toLowerCase() === fill) return
    obj.set({ fill })
    markDirty(obj)
    isChanged = true
  })
  return isChanged
}

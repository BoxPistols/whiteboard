import type { fabric } from 'fabric'
import { boxContainsPoint, getSceneBox, getSceneCenter } from '../geometry/absolute'
import { pickReadableTextColor } from '../label/shapeLabel'
import { isTextObject } from '../text/textTypes'

// 利用者が選んだ色は変えず、既定の白・黒だけを対象にする
const DEFAULT_COLORS = new Set(['#000000', '#000', 'black', '#ffffff', '#fff', 'white'])
const SURFACE_TYPES = new Set(['rect', 'ellipse', 'circle', 'polygon'])

// 文字のすぐ後ろにある図形の塗り。何も無ければ undefined
const surfaceBehind = (canvas: fabric.StaticCanvas, obj: fabric.Object): unknown => {
  const all = canvas.getObjects()
  const center = getSceneCenter(obj)
  return all
    .slice(0, all.indexOf(obj))
    .reverse()
    .find(
      (o) =>
        SURFACE_TYPES.has(o.type ?? '') &&
        o.visible !== false &&
        typeof o.fill === 'string' &&
        o.fill !== '' &&
        o.fill !== 'transparent' &&
        boxContainsPoint(getSceneBox(o), center)
    )?.fill
}

// 既定色の文字を、後ろの色に合わせて読みやすい白か黒にする。変わったものがあれば true
export const adjustDefaultTextColors = (
  canvas: fabric.StaticCanvas,
  background: string
): boolean => {
  let isChanged = false
  canvas.getObjects().forEach((obj) => {
    if (!isTextObject(obj) || typeof obj.fill !== 'string' || obj.data?.tokenRefs?.fill) return
    if (!DEFAULT_COLORS.has(obj.fill.trim().toLowerCase())) return
    const fill = pickReadableTextColor(surfaceBehind(canvas, obj), background)
    if (obj.fill.toLowerCase() === fill) return
    obj.set({ fill })
    obj.dirty = true
    isChanged = true
  })
  return isChanged
}

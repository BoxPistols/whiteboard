import type { fabric } from 'fabric'
import { boxContainsPoint, getSceneCenter } from '../geometry/absolute'
import { markDirty, pickReadableTextColor } from '../label/shapeLabel'
import { isTextObject } from '../text/textTypes'
import { isPhoto, readScene } from './backdrop'
import { toneOf } from './boardTone'
import { rememberChosen } from './chosenColor'

// 利用者が選んだ色は変えず、既定の白・黒だけを対象にする
const DEFAULT_COLORS = new Set(['#000000', '#000', 'black', '#ffffff', '#fff', 'white'])

// 選んだ色が既定の白・黒のままの文字か。いまの色ではなく、選んだ色で見分ける
export const hasAutoColor = (obj: fabric.Object): boolean => {
  const { fill, data } = obj
  if (!isTextObject(obj) || typeof fill !== 'string') return false
  // トークンの色は、トークンの値に任せる
  if (data?.tokenRefs?.fill || data?.tokenRefs?.textFill) return false
  return DEFAULT_COLORS.has((data?.baseFill ?? fill).trim().toLowerCase())
}

// 既定色の文字を、すぐ後ろの色に合わせて読みやすい白か黒にする。変わったものがあれば true
export const adjustDefaultTextColors = (
  canvas: fabric.StaticCanvas,
  background: string
): boolean => {
  const scene = readScene(canvas.getObjects())
  const tone = toneOf(background)
  let isChanged = false
  scene.objects.forEach((obj, index) => {
    if (!hasAutoColor(obj)) return
    const center = getSceneCenter(obj)
    const surface = scene.findBehind(index, (box) => boxContainsPoint(box, center))
    // 写真の上では、読みやすい色を決められないため、選んだ色のままにする
    const isOnPhoto = !!surface && isPhoto(surface)
    const fill = isOnPhoto
      ? (obj.data?.baseFill ?? String(obj.fill))
      : pickReadableTextColor(surface?.fill, background)
    // 自動をオフにしても、いまの色のまま残るようにする
    if (obj.data?.baseFill !== fill || obj.data.fillTone !== tone) {
      rememberChosen(obj, 'fill', fill, tone)
    }
    if (String(obj.fill).toLowerCase() === fill.toLowerCase()) return
    obj.set({ fill })
    markDirty(obj)
    isChanged = true
  })
  return isChanged
}

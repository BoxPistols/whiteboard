import type { Point2D } from '../geometry/linear'

// 押した位置からこれだけ離れるまでは、手の揺れとみなす（px）
export const MOUSE_DRAG_SLOP = 3
export const TOUCH_DRAG_SLOP = 10

type ModifierKeys = Pick<MouseEvent, 'shiftKey' | 'altKey' | 'ctrlKey' | 'metaKey'>

const pressed = new Set<number>()
let isTouch = false
let position: Point2D = { x: 0, y: 0 }
let modifiers: Partial<ModifierKeys> = {}

// マウスのボタンか指を、いま押しているか
export const isPointerPressed = (): boolean => pressed.size > 0

// 最後に使ったのが指か。指は狙った所から外れやすいため、つかめる範囲を広げるのに使う
export const isTouchPointer = (): boolean => isTouch

export const getDragSlop = (): number => (isTouch ? TOUCH_DRAG_SLOP : MOUSE_DRAG_SLOP)

// 最後にポインターがあった位置（画面の左上から）
export const getPointerPosition = (): Point2D => position

// いま押している Shift・Alt・⌘・Ctrl
export const getModifierKeys = (): Partial<ModifierKeys> => modifiers

const readKeys = ({ shiftKey, altKey, ctrlKey, metaKey }: ModifierKeys): void => {
  modifiers = { shiftKey, altKey, ctrlKey, metaKey }
}
const read = (e: PointerEvent): void => {
  readKeys(e)
  isTouch = e.pointerType === 'touch'
  // 2本目からの指では、位置を動かさない
  if (e.isPrimary !== false) position = { x: e.clientX, y: e.clientY }
}

const handleDown = (e: PointerEvent): void => {
  // 離したことが届かなかったものが残らないよう、新しく押し始めたら数え直す
  if (e.isPrimary !== false) pressed.clear()
  pressed.add(e.pointerId)
  read(e)
}
const handleMove = (e: PointerEvent): void => {
  // ウィンドウの外でボタンを離していたとき
  if (e.pointerType === 'mouse' && e.buttons === 0) pressed.clear()
  read(e)
}
const handleUp = (e: PointerEvent): void => {
  pressed.delete(e.pointerId)
}
const handleBlur = (): void => pressed.clear()

// 画面のどこを押しても分かるよう、ほかの処理より先に window で受け取る
export const trackPointer = (): (() => void) => {
  const options = { capture: true }
  window.addEventListener('pointerdown', handleDown, options)
  window.addEventListener('pointermove', handleMove, options)
  window.addEventListener('pointerup', handleUp, options)
  window.addEventListener('pointercancel', handleUp, options)
  window.addEventListener('keydown', readKeys, options)
  window.addEventListener('keyup', readKeys, options)
  window.addEventListener('blur', handleBlur)
  return () => {
    window.removeEventListener('pointerdown', handleDown, options)
    window.removeEventListener('pointermove', handleMove, options)
    window.removeEventListener('pointerup', handleUp, options)
    window.removeEventListener('pointercancel', handleUp, options)
    window.removeEventListener('keydown', readKeys, options)
    window.removeEventListener('keyup', readKeys, options)
    window.removeEventListener('blur', handleBlur)
    pressed.clear()
  }
}

// 画面の左上から測った位置
export const clientPointOf = ({ clientX, clientY }: Pick<Touch, 'clientX' | 'clientY'>) => ({
  x: clientX,
  y: clientY,
})

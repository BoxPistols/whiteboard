import type { Point2D } from '../geometry/linear'
import { clientPointOf, MOUSE_DRAG_SLOP, TOUCH_DRAG_SLOP } from './pointer'

// 指でも、触れてすぐにつかめる印（つまみ）。スクロールが始まらないよう、touch-none も当てる
export const DRAG_GRIP_ATTRIBUTE = 'data-drag-grip'

// 指で押し続けて、つかむまでの時間
const LIFT_MS = 250
const LIFT_VIBRATION_MS = 10
// 動かさずにこれだけ押し続けて離すと、右クリックと同じメニューを開く
const MENU_MS = 500
// 一覧の端にこれだけ近づいたら、隠れている所を送る
const EDGE = 28
const SCROLL_STEP = 6

export interface DragHandlers<T> {
  // 押した要素から、つかむものを決める。つかめない所なら null
  pick: (target: Element) => T | null
  onLift: (item: T, at: Point2D, isTouch: boolean) => void
  // つかんで動かしている間、毎フレーム呼ぶ
  onDrag?: (item: T, at: Point2D) => void
  // 途中でやめたときは呼ばない
  onDrop: (item: T, at: Point2D) => void
  // 離したときと、途中でやめたとき。onDrop より先に呼ぶ
  onEnd: () => void
}

interface Press<T> {
  item: T
  target: Element
  pointerId: number
  isMouse: boolean
  // 押した所から少し動かすだけで、つかめるか。ほかの所の指は、スクロールと区別するため、長押しでつかむ
  isDirect: boolean
  time: number
  start: Point2D
  at: Point2D
  isLifted: boolean
  isMoved: boolean
}

// 指で触れない端末のペンは、マウスと同じように動く（ペンタブレットなど）
const isMouseLike = ({ pointerType }: PointerEvent): boolean =>
  pointerType === 'mouse' ||
  (pointerType === 'pen' && !window.matchMedia('(any-pointer: coarse)').matches)

const canScroll = (el: Element): boolean =>
  el.scrollHeight > el.clientHeight && /auto|scroll/.test(getComputedStyle(el).overflowY)

const isInScroller = (el: Element | null): boolean =>
  !!el && (canScroll(el) || isInScroller(el.parentElement))

// 右クリックと同じ「メニューを開く」イベントを送る。受け取るものがあれば true
const sendContextMenu = (target: Element, { x, y }: Point2D): boolean =>
  !target.dispatchEvent(
    new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y })
  )

// 動かし終えて離したときの click で、押したことにならないようにする
const swallowClick = (): void => {
  const block = (e: MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
  }
  window.addEventListener('click', block, { capture: true, once: true })
  setTimeout(() => window.removeEventListener('click', block, true))
}

export const scrollNearEdge = (list: HTMLElement, y: number): void => {
  const { top, bottom } = list.getBoundingClientRect()
  if (y < top + EDGE) list.scrollTop -= SCROLL_STEP
  else if (y > bottom - EDGE) list.scrollTop += SCROLL_STEP
}

// area の中のものを、マウス・指・ペンでつかんで動かす。
// 指では、つまみならすぐに、ほかの所は長押しでつかむ。一覧を送れない向きに引いたときも、すぐにつかむ
export const listenDrag = <T>(
  area: HTMLElement,
  getHandlers: () => DragHandlers<T>
): (() => void) => {
  let press: Press<T> | null = null
  let liftTimer = 0
  let frame = 0
  // つかんだ後の指の動きを、スクロールや click に使わせない
  let isTaken = false

  const stop = () => {
    clearTimeout(liftTimer)
    cancelAnimationFrame(frame)
    window.removeEventListener('pointerdown', stop, true)
    window.removeEventListener('pointermove', handleMove)
    window.removeEventListener('pointerup', handleUp)
    window.removeEventListener('pointercancel', stop)
    const wasLifted = press?.isLifted
    press = null
    if (wasLifted) getHandlers().onEnd()
  }

  const update = () => {
    if (press?.isMoved) getHandlers().onDrag?.(press.item, press.at)
    frame = requestAnimationFrame(update)
  }
  const lift = () => {
    if (!press) return
    press.isLifted = true
    isTaken = true
    if (!press.isMouse) navigator.vibrate?.(LIFT_VIBRATION_MS)
    getHandlers().onLift(press.item, press.at, !press.isMouse)
    frame = requestAnimationFrame(update)
  }

  const handleMove = (e: PointerEvent) => {
    if (!press || e.pointerId !== press.pointerId) return
    // 画面の外でボタンを離していたとき
    if (press.isMouse && e.buttons === 0) {
      stop()
      return
    }
    press.at = clientPointOf(e)
    if (press.isMoved) return
    const dx = Math.abs(press.at.x - press.start.x)
    const dy = Math.abs(press.at.y - press.start.y)
    if (Math.hypot(dx, dy) <= (press.isDirect ? MOUSE_DRAG_SLOP : TOUCH_DRAG_SLOP)) return
    if (!press.isLifted && !press.isDirect && dy >= dx && isInScroller(press.target)) {
      stop()
      return
    }
    press.isMoved = true
    clearTimeout(liftTimer)
    if (!press.isLifted) lift()
  }

  const handleUp = (e: PointerEvent) => {
    if (!press || e.pointerId !== press.pointerId) return
    const { item, target, isMouse, time, start, at, isMoved } = press
    stop()
    if (isMoved) {
      swallowClick()
      getHandlers().onDrop(item, at)
      return
    }
    // メニューの無い所では、ゆっくり押しただけとみなして、click に任せる
    isTaken = !isMouse && Date.now() - time >= MENU_MS && sendContextMenu(target, start)
  }

  const handleDown = (e: PointerEvent) => {
    isTaken = false
    const target = e.target as Element
    const item = e.isPrimary && e.button === 0 ? getHandlers().pick(target) : null
    if (item === null) return
    const at = clientPointOf(e)
    const isMouse = isMouseLike(e)
    press = {
      item,
      target,
      pointerId: e.pointerId,
      isMouse,
      isDirect: isMouse || !!target.closest(`[${DRAG_GRIP_ATTRIBUTE}]`),
      time: Date.now(),
      start: at,
      at,
      isLifted: false,
      isMoved: false,
    }
    if (!press.isDirect) liftTimer = window.setTimeout(lift, LIFT_MS)
    // 2本目の指が触れたら、動かすのをやめる。つかんだ後は写しが画面を覆うため、画面全体で待つ
    window.addEventListener('pointerdown', stop, true)
    window.addEventListener('pointermove', handleMove)
    window.addEventListener('pointerup', handleUp)
    window.addEventListener('pointercancel', stop)
  }

  const handleTouch = (e: TouchEvent) => {
    if (isTaken && e.cancelable) e.preventDefault()
  }
  // 指の長押しで端末が開くメニューは、動かさずに離すまで待つ
  const handleContextMenu = (e: MouseEvent) => {
    if (!press) return
    if (press.isMouse) {
      stop()
      return
    }
    e.preventDefault()
    e.stopPropagation()
  }
  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !press?.isLifted) return
    e.preventDefault()
    e.stopImmediatePropagation()
    stop()
    window.addEventListener('pointerup', swallowClick, { once: true })
  }

  area.addEventListener('pointerdown', handleDown)
  area.addEventListener('touchmove', handleTouch, { passive: false })
  area.addEventListener('touchend', handleTouch, { passive: false })
  area.addEventListener('contextmenu', handleContextMenu, true)
  // 動かしている間の Esc は、小窓を閉じずに、動かすのをやめる。
  // 閉じるキーを待つ小窓より先に受け取れるよう、はじめから待っておく
  window.addEventListener('keydown', handleKeyDown, true)
  return () => {
    stop()
    area.removeEventListener('pointerdown', handleDown)
    area.removeEventListener('touchmove', handleTouch)
    area.removeEventListener('touchend', handleTouch)
    area.removeEventListener('contextmenu', handleContextMenu, true)
    window.removeEventListener('keydown', handleKeyDown, true)
  }
}

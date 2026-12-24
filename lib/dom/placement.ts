export interface Placement {
  side: 'top' | 'bottom'
  align: 'start' | 'center' | 'end'
  // 元の要素とのすき間
  gap?: number
  // 反対側に回したときのすき間（指定が無ければ gap と同じ）
  flipGap?: number
}

export interface Size {
  width: number
  height: number
}

export type AnchorRect = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>

export interface Position {
  left: number
  top: number
}

const MARGIN = 8
const DEFAULT_GAP = 8

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(value, max))

// at に置いたものが、rect に重なるか
export const isOverlapping = (at: Position, { width, height }: Size, rect: AnchorRect): boolean =>
  at.left < rect.right &&
  at.left + width > rect.left &&
  at.top < rect.bottom &&
  at.top + height > rect.top

// 元の要素のそばに置く位置を決める。
// 範囲（bounds）に入りきらないときは反対側に回し、端では内側へずらす。
// 隠したくない範囲（avoid）に重なるときは、反対側、avoid の左右、avoid の下の順に空いた所を探す
export const placeNear = (
  anchor: AnchorRect,
  size: Size,
  bounds: AnchorRect,
  { side, align, gap = DEFAULT_GAP, flipGap = gap }: Placement,
  avoid?: AnchorRect | null
): Position => {
  const { width, height } = size
  const above = anchor.top - (side === 'top' ? gap : flipGap) - height
  const below = anchor.bottom + (side === 'bottom' ? gap : flipGap)
  const [minTop, maxTop] = [bounds.top + MARGIN, bounds.bottom - MARGIN - height]
  const [minLeft, maxLeft] = [bounds.left + MARGIN, bounds.right - MARGIN - width]
  const isAbove =
    side === 'top' ? above >= minTop || below > maxTop : below > maxTop && above >= minTop
  const aligned = {
    start: anchor.left,
    center: (anchor.left + anchor.right - width) / 2,
    end: anchor.right - width,
  }[align]
  const left = clamp(aligned, minLeft, maxLeft)
  const top = clamp(isAbove ? above : below, minTop, maxTop)
  if (!avoid || !isOverlapping({ left, top }, size, avoid)) return { left, top }

  // 元の要素（開いたボタン）と高さが重なるときは、その横まで寄せて、どちらも隠さない
  const isLevel = top < anchor.bottom && top + height > anchor.top
  const beside = [
    (isLevel ? Math.min(avoid.left, anchor.left) : avoid.left) - gap - width,
    (isLevel ? Math.max(avoid.right, anchor.right) : avoid.right) + gap,
  ].sort((a, b) => Math.abs(a - left) - Math.abs(b - left))
  const isFree = (at: Position) =>
    at.left === clamp(at.left, minLeft, maxLeft) &&
    at.top === clamp(at.top, minTop, maxTop) &&
    ![avoid, anchor].some((rect) => isOverlapping(at, size, rect))
  const candidates = [
    { left, top: above },
    { left, top: below },
    ...beside.map((x) => ({ left: x, top })),
    { left, top: avoid.bottom + gap },
  ]
  return candidates.find(isFree) ?? { left, top }
}

// 画面の見えている範囲（キーボードが出ている間は、その分だけ狭い）
export const getViewBounds = (): AnchorRect => {
  const { visualViewport, innerWidth, innerHeight } = window
  const { offsetLeft: left = 0, offsetTop: top = 0 } = visualViewport ?? {}
  return {
    left,
    top,
    right: left + (visualViewport?.width ?? innerWidth),
    bottom: top + (visualViewport?.height ?? innerHeight),
  }
}

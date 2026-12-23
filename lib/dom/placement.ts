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

const MARGIN = 8
const DEFAULT_GAP = 8

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(value, max))

// 元の要素のそばに置く位置を決める。
// 範囲（bounds）に入りきらないときは反対側に回し、端では内側へずらす
export const placeNear = (
  anchor: AnchorRect,
  { width, height }: Size,
  bounds: AnchorRect,
  { side, align, gap = DEFAULT_GAP, flipGap = gap }: Placement
): { left: number; top: number } => {
  const above = anchor.top - (side === 'top' ? gap : flipGap) - height
  const below = anchor.bottom + (side === 'bottom' ? gap : flipGap)
  const [top, bottom] = [bounds.top + MARGIN, bounds.bottom - MARGIN - height]
  const isAbove = side === 'top' ? above >= top || below > bottom : below > bottom && above >= top
  const left = {
    start: anchor.left,
    center: (anchor.left + anchor.right - width) / 2,
    end: anchor.right - width,
  }[align]
  return {
    left: clamp(left, bounds.left + MARGIN, bounds.right - MARGIN - width),
    top: clamp(isAbove ? above : below, top, bottom),
  }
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

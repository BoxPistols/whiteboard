import type { SnapBox } from './snapping'
import type { SpacingGuide } from './spacingSnap'

// 近くの要素と同じ大きさになる所への吸着。純粋関数として fabric から切り離している。

export interface SizeSnap {
  delta: number
  // 変えた後の範囲 box と、同じ大きさの相手の、両方に出す寸法の線。辺から margin だけ離す
  guidesFor: (box: SnapBox, margin: number) => SpacingGuide[]
}

type Axis = 'h' | 'v'

const EPSILON = 0.5

const sizeOf = (box: SnapBox, axis: Axis): number => (axis === 'h' ? box.width : box.height)

const isBeside = (a: SnapBox, b: SnapBox): boolean =>
  a.top < b.top + b.height && b.top < a.top + a.height
const isAbove = (a: SnapBox, b: SnapBox): boolean =>
  a.left < b.left + b.width && b.left < a.left + a.width

// 離れている距離（同じ行か同じ列にあるため、もう片方の向きは 0 になる）
const distance = (a: SnapBox, b: SnapBox): number =>
  Math.max(0, a.left - b.left - b.width, b.left - a.left - a.width) +
  Math.max(0, a.top - b.top - b.height, b.top - a.top - a.height)

const measure = (box: SnapBox, axis: Axis, margin: number): SpacingGuide =>
  axis === 'h'
    ? { orientation: 'h', pos: box.top - margin, start: box.left, end: box.left + box.width }
    : {
        orientation: 'v',
        pos: box.left + box.width + margin,
        start: box.top,
        end: box.top + box.height,
      }

// 同じ行か同じ列にある要素と、幅（h）か高さ（v）がそろう大きさが近くにあれば、そこまでの差を返す
export const snapSize = (
  active: SnapBox,
  others: SnapBox[],
  axis: Axis,
  size: number,
  threshold: number
): SizeSnap | null => {
  const [best] = others
    .filter((other) => isBeside(active, other) || isAbove(active, other))
    .map((other) => ({ other, delta: sizeOf(other, axis) - size }))
    .filter(({ delta }) => Math.abs(delta) <= threshold)
    .sort(
      (a, b) =>
        Math.abs(a.delta) - Math.abs(b.delta) ||
        distance(active, a.other) - distance(active, b.other)
    )
  if (!best) return null
  return {
    delta: best.delta,
    guidesFor: (box, margin) =>
      Math.abs(sizeOf(box, axis) - sizeOf(best.other, axis)) <= EPSILON
        ? [measure(box, axis, margin), measure(best.other, axis, margin)]
        : [],
  }
}

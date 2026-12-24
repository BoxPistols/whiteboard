import type { SnapBox } from './snapping'

// 等間隔に並ぶ位置への吸着。純粋関数として fabric から切り離している。

// 間隔を示す線分（シーン座標）。h=横方向の間隔、v=縦方向の間隔
export interface SpacingGuide {
  orientation: 'v' | 'h'
  pos: number
  start: number
  end: number
}

export interface SpacingSnap {
  delta: number
  guides: SpacingGuide[]
}

// 横並び・縦並びを同じ計算で扱うための、並ぶ向き（start/end）と交差する向き（low/high）の範囲
interface Span {
  start: number
  end: number
  low: number
  high: number
}

type Axis = 'h' | 'v'

const EPSILON = 0.5

const toSpan = (b: SnapBox, axis: Axis): Span =>
  axis === 'h'
    ? { start: b.left, end: b.left + b.width, low: b.top, high: b.top + b.height }
    : { start: b.top, end: b.top + b.height, low: b.left, high: b.left + b.width }

const isSameRow = (a: Span, b: Span) => a.low < b.high && b.low < a.high

interface Candidate {
  start: number
  gaps: [Span, Span][]
}

// 隣り合う2つの間隔と同じ間隔になる位置と、両隣のちょうど真ん中になる位置を挙げる
const listCandidates = (size: number, center: number, row: Span[]): Candidate[] => {
  const pairs = row
    .slice(1)
    .map((next, i): [Span, Span] => [row[i], next])
    .filter(([a, b]) => b.start - a.end > EPSILON)
  const repeated = pairs.flatMap(([a, b]): Candidate[] => {
    const gap = b.start - a.end
    const after = b.end + gap
    const before = a.start - gap - size
    const asSpan = (start: number): Span => ({ ...b, start, end: start + size })
    return [
      {
        start: after,
        gaps: [
          [a, b],
          [b, asSpan(after)],
        ],
      },
      {
        start: before,
        gaps: [
          [asSpan(before), a],
          [a, b],
        ],
      },
    ]
  })
  const left = [...row].reverse().find((s) => s.end <= center)
  const right = row.find((s) => s.start >= center)
  if (!left || !right || right.start - left.end < size) return repeated
  const start = (left.end + right.start - size) / 2
  const middle: Span = { ...left, start, end: start + size }
  return [
    ...repeated,
    {
      start,
      gaps: [
        [left, middle],
        [middle, right],
      ],
    },
  ]
}

// 並びの間隔がそろう位置が近くにあれば、そこまでの移動量と間隔の線を返す
export const computeSpacingSnap = (
  active: SnapBox,
  others: SnapBox[],
  axis: Axis,
  threshold: number
): SpacingSnap | null => {
  const own = toSpan(active, axis)
  const row = others
    .map((b) => toSpan(b, axis))
    .filter((s) => isSameRow(s, own))
    .sort((a, b) => a.start - b.start)
  if (row.length < 2) return null
  const size = own.end - own.start
  const [best] = listCandidates(size, own.start + size / 2, row)
    .map((c) => ({ ...c, delta: c.start - own.start }))
    .filter((c) => Math.abs(c.delta) <= threshold)
    .sort((a, b) => Math.abs(a.delta) - Math.abs(b.delta))
  if (!best) return null
  const pos = (own.low + own.high) / 2
  return {
    delta: best.delta,
    guides: best.gaps.map(([a, b]) => ({ orientation: axis, pos, start: a.end, end: b.start })),
  }
}

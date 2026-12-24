// オブジェクト間のスマートスナップ計算（Figma 風の整列スナップ＋ガイド線）。
// 純粋関数として fabric から切り離し、ユニットテスト可能にしている。

// スナップのしきい値（画面 px）。シーン座標では zoom で割って使う。
export const SNAP_THRESHOLD_PX = 6

export interface SnapBox {
  left: number
  top: number
  width: number
  height: number
}

// ガイド線（シーン座標）。v=縦線(x 固定), h=横線(y 固定)。start/end は線の伸びる範囲。
export interface SnapGuide {
  orientation: 'v' | 'h'
  pos: number
  start: number
  end: number
}

export interface SnapResult {
  dx: number
  dy: number
  guides: SnapGuide[]
}

// 整列基準: 左/中央/右（X）、上/中央/下（Y）
function xEdges(b: SnapBox): number[] {
  return [b.left, b.left + b.width / 2, b.left + b.width]
}
function yEdges(b: SnapBox): number[] {
  return [b.top, b.top + b.height / 2, b.top + b.height]
}

interface Match {
  delta: number
  pos: number
  other: SnapBox
}

// values のどれかがそろう、いちばん近い位置を探す
const findMatch = (
  values: number[],
  others: SnapBox[],
  edgesOf: (box: SnapBox) => number[],
  threshold: number
): Match | null => {
  let best: Match | null = null
  for (const other of others) {
    for (const pos of edgesOf(other)) {
      for (const value of values) {
        const delta = pos - value
        const distance = Math.abs(delta)
        if (distance <= threshold && (!best || distance < Math.abs(best.delta))) {
          best = { delta, pos, other }
        }
      }
    }
  }
  return best
}

export interface EdgeSnap {
  dx: number
  dy: number
  hasX: boolean
  hasY: boolean
  // そろった後の範囲 box から、相手まで伸ばした案内の線
  guidesFor: (box: SnapBox) => SnapGuide[]
}

/**
 * 縦の辺の位置 xs と横の辺の位置 ys を、others の左・中央・右、上・中央・下にそろえる。
 * X 軸 / Y 軸は独立に、最も近い整列（しきい値以内）を1つずつ採用する。
 * @param threshold シーン座標でのしきい値（= 画面 px / zoom）
 */
export const snapEdges = (
  xs: number[],
  ys: number[],
  others: SnapBox[],
  threshold: number
): EdgeSnap => {
  const x = findMatch(xs, others, xEdges, threshold)
  const y = findMatch(ys, others, yEdges, threshold)
  return {
    dx: x?.delta ?? 0,
    dy: y?.delta ?? 0,
    hasX: !!x,
    hasY: !!y,
    guidesFor: (box) => [
      ...(x
        ? [
            {
              orientation: 'v' as const,
              pos: x.pos,
              start: Math.min(box.top, x.other.top),
              end: Math.max(box.top + box.height, x.other.top + x.other.height),
            },
          ]
        : []),
      ...(y
        ? [
            {
              orientation: 'h' as const,
              pos: y.pos,
              start: Math.min(box.left, y.other.left),
              end: Math.max(box.left + box.width, y.other.left + y.other.width),
            },
          ]
        : []),
    ],
  }
}

// active を others に整列させるための (dx, dy) とガイド線を計算する
export function computeSnap(active: SnapBox, others: SnapBox[], threshold: number): SnapResult {
  const { dx, dy, guidesFor } = snapEdges(xEdges(active), yEdges(active), others, threshold)
  return {
    dx,
    dy,
    guides: guidesFor({ ...active, left: active.left + dx, top: active.top + dy }),
  }
}

const ALIGNED_TOLERANCE = 0.5

// 比を保つなどで一方の向きしかそろえられなかったとき、実際にそろっている線だけを残す
export const keepAligned = (guides: SnapGuide[], box: SnapBox): SnapGuide[] =>
  guides.filter(({ orientation, pos }) =>
    (orientation === 'v' ? xEdges(box) : yEdges(box)).some(
      (edge) => Math.abs(edge - pos) <= ALIGNED_TOLERANCE
    )
  )

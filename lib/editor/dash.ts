const MIN_DASH = 4
const DASH_RATIO = 3
const GAP_RATIO = 2.5

// 破線の間隔。太い線でもつながって見えないよう、線の太さに比例させる
export const dashFor = (strokeWidth: number): number[] => [
  Math.max(MIN_DASH, strokeWidth * DASH_RATIO),
  Math.max(MIN_DASH, strokeWidth * GAP_RATIO),
]

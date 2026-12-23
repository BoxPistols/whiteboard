export type AnchorSide = 'top' | 'right' | 'bottom' | 'left'

// 線・矢印の端がつながっている相手。side も at も無ければ、相手の中心に向けて輪郭上の最短位置につなぐ
export interface ConnectorEnd {
  id: string
  side?: AnchorSide
  // 相手の上の、離した点。相手の中心を 0、縁を ±1 とした位置で、大きさを変えても同じ所を指す
  at?: { x: number; y: number }
}

export interface ConnectorEnds {
  start?: ConnectorEnd
  end?: ConnectorEnd
}

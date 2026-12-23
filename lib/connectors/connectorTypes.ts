export type AnchorSide = 'top' | 'right' | 'bottom' | 'left'

// 線・矢印の端がつながっている相手。side が無ければ、相手の中心に向けて輪郭上の最短位置につなぐ
export interface ConnectorEnd {
  id: string
  side?: AnchorSide
}

export interface ConnectorEnds {
  start?: ConnectorEnd
  end?: ConnectorEnd
}

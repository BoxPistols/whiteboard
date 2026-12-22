import type { fabric } from 'fabric'
import { findStickyPartnerOnCanvas } from '../storeHelpers'

export const STICKY_PAD = 16
export const STICKY_MIN_SIZE = 180

export const isStickyText = (obj: fabric.Object): boolean =>
  obj.data?.type === 'sticky' && obj.data.stickyRole === 'text'

// 付箋の背景と本文の相対位置を揃える（動かした側を基準に相棒を追従させる）
export const syncStickyPosition = (canvas: fabric.Canvas, moved: fabric.Object): void => {
  const partner = findStickyPartnerOnCanvas(canvas, moved)
  // 複数選択の中では両者とも選択枠の局所座標で一緒に動くため、触らない
  if (!partner || moved.group || partner.group) return
  const sign = moved.data?.stickyRole === 'bg' ? 1 : -1
  partner.set({
    left: (moved.left ?? 0) + STICKY_PAD * sign,
    top: (moved.top ?? 0) + STICKY_PAD * sign,
  })
  partner.setCoords()
}

// 背景をリサイズしたとき、本文の折り返し幅を合わせる
export const fitStickyText = (canvas: fabric.Canvas, bg: fabric.Object): void => {
  const text = findStickyPartnerOnCanvas(canvas, bg)
  if (!text) return
  text.set({ width: Math.max(1, (bg.width ?? 0) - STICKY_PAD * 2) })
  if (bg.data) bg.data.stickyMinHeight = bg.height
  syncStickyPosition(canvas, bg)
}

// 同じコンポーネントから展開した付箋どうしが、互いを相棒と誤認しないよう組のIDを振り直す
export const renewStickyIds = (objects: fabric.Object[]): void => {
  const map = new Map<string, string>()
  objects.forEach((obj) => {
    const current = obj.data?.stickyId
    if (!obj.data || !current) return
    const next = map.get(current) ?? crypto.randomUUID()
    map.set(current, next)
    obj.data = { ...obj.data, stickyId: next }
  })
}

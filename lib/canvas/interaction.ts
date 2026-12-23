import { fabric } from 'fabric'
import type { Point2D } from '../geometry/linear'
import type { CanvasInternals } from './internals'

export interface InteractionPolicy {
  // true: 当たり、false: 対象にしない、undefined: fabric の通常の判定に任せる。
  // pointer は画面（canvas 要素）上の位置
  hitTest?: (obj: fabric.Object, pointer: Point2D) => boolean | undefined
  // 範囲選択で囲まれた要素を、選択してよいものに絞り込む
  refineMarquee?: (objects: fabric.Object[], e: Event) => fabric.Object[]
}

const policies = new WeakMap<object, InteractionPolicy>()

export const setInteractionPolicy = (
  canvas: fabric.Canvas,
  policy: InteractionPolicy | null
): void => {
  if (policy) policies.set(canvas, policy)
  else policies.delete(canvas)
}

let isInstalled = false

// クリックと範囲選択の対象を、キャンバスごとの方針で調整できるようにする
export const installInteractionPolicy = (): void => {
  if (isInstalled) return
  isInstalled = true
  const proto = fabric.Canvas.prototype as unknown as CanvasInternals
  const { _checkTarget: checkTarget, _collectObjects: collectObjects } = proto
  proto._checkTarget = function (this: CanvasInternals, pointer, obj, globalPointer) {
    if (obj && obj.type !== 'activeSelection') {
      const verdict = policies.get(this)?.hitTest?.(obj, globalPointer)
      if (verdict !== undefined) return verdict
    }
    return checkTarget.call(this, pointer, obj, globalPointer)
  }
  proto._collectObjects = function (this: CanvasInternals, e) {
    const objects = collectObjects.call(this, e)
    return policies.get(this)?.refineMarquee?.(objects, e) ?? objects
  }
}

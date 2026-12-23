import { fabric } from 'fabric'
import type { Point2D } from '../geometry/linear'
import type { CanvasInternals } from './internals'

export interface InteractionPolicy {
  // 押した位置の要素を、奥から手前の順に並んだ候補の中から選ぶ。pointer は画面（canvas 要素）上の位置
  pick?: (objects: fabric.Object[], pointer: Point2D) => fabric.Object | undefined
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
  const { findTarget, _searchPossibleTargets: search, _collectObjects: collectObjects } = proto
  // まとめて選んだものが、選択の枠の外に出ている所（フレームの名前や、線のすぐ横）を押したときも、
  // その1つだけではなく、選んだもの全体をつかむ
  proto.findTarget = function (this: CanvasInternals, e, skipGroup) {
    const target = findTarget.call(this, e, skipGroup)
    const { _activeObject: active } = this
    if (skipGroup || !target || active?.type !== 'activeSelection') return target
    return (active as fabric.ActiveSelection).contains(target) ? active : target
  }
  proto._searchPossibleTargets = function (this: CanvasInternals, objects, pointer) {
    const pick = policies.get(this)?.pick
    return pick ? pick(objects, pointer) : search.call(this, objects, pointer)
  }
  proto._collectObjects = function (this: CanvasInternals, e) {
    const objects = collectObjects.call(this, e)
    return policies.get(this)?.refineMarquee?.(objects, e) ?? objects
  }
}

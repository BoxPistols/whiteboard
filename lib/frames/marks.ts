import type { fabric } from 'fabric'
import { childObjectsOf } from '../canvas/objectLists'
import { isMosaic } from '../canvas/mosaic'
import { isConnector } from '../connectors/connectors'
import { boxCenter, boxContainsBox, boxContainsPoint, type SceneBox } from '../geometry/absolute'
import { isLinearObject } from '../geometry/linear'

// 自動で並べる要素の上に描いた、下線や書き込み、モザイク。並びには入れず、載っている要素を ID で覚えておき
// （data.markOf）、その要素と同じだけ動かす。位置から毎回決め直すと、文が長くなって要素が重なった間に、
// となりの要素の上へ移ってしまう

// 書き込みの、この割合より多くが要素に重なっていれば、中心が外れていても、その要素に載っているとみなす
const MIN_COVERAGE = 0.25

const isDrawing = (obj: fabric.Object): boolean => isLinearObject(obj) || obj.type === 'path'

// 要素に載せられるものか。書き込みだけをまとめたグループや部品は、まとめる前の印を持っている
export const canBeMark = (obj: fabric.Object): boolean =>
  !isConnector(obj) && (isDrawing(obj) || isMosaic(obj) || !!obj.data?.markOf)

type IdKey = 'id' | 'nodeId'

const visitIds = (obj: fabric.Object, key: IdKey, visit: (id: string) => void): void => {
  const id = obj.data?.[key]
  if (id) visit(id)
  childObjectsOf(obj).forEach((child) => visitIds(child, key, visit))
}

// objects のうち、書き込みが載っている要素を引く関数を作る。載っていた要素をグループに入れたときは、
// そのグループを返す。書き込みに載っている書き込みは、並べる要素が決まらないため数えない
export const createCarrierLookup = (
  objects: fabric.Object[],
  key: IdKey = 'id'
): ((mark: fabric.Object) => fabric.Object | undefined) => {
  if (!objects.some((o) => o.data?.markOf)) return () => undefined
  const carriers = new Map<string, fabric.Object>()
  objects
    .filter((o) => !isConnector(o) && !o.data?.markOf)
    .forEach((obj) => visitIds(obj, key, (id) => carriers.set(id, obj)))
  return (mark) => (isConnector(mark) ? undefined : carriers.get(mark.data?.markOf ?? ''))
}

const areaOf = ({ width, height }: SceneBox): number => Math.max(width, 1) * Math.max(height, 1)

const coverageOf = (box: SceneBox, outer: SceneBox): number => {
  const width = Math.min(box.left + box.width, outer.left + outer.width)
  const height = Math.min(box.top + box.height, outer.top + outer.height)
  const x = width - Math.max(box.left, outer.left)
  const y = height - Math.max(box.top, outer.top)
  return x <= 0 || y <= 0 ? 0 : (x * y) / areaOf(box)
}

// 書き込みの下にある要素。いくつも重なっていれば、いちばん小さなもの。
// 線どうしは、交わっただけで載せないよう、すっかり囲まれているときだけにする
export const findCarrier = (
  mark: SceneBox,
  objects: fabric.Object[],
  boxOf: (obj: fabric.Object) => SceneBox
): fabric.Object | undefined => {
  const candidates = objects
    .filter((o) => o.visible !== false && !isConnector(o) && !o.data?.markOf)
    .map((obj) => ({ obj, box: boxOf(obj) }))
  const center = boxCenter(mark)
  const [under] = candidates
    .filter(({ obj, box }) =>
      isDrawing(obj) ? boxContainsBox(box, mark) : boxContainsPoint(box, center)
    )
    .sort((a, b) => areaOf(a.box) - areaOf(b.box))
  if (under) return under.obj
  const [beside] = candidates
    .filter(({ obj }) => !isDrawing(obj))
    .map(({ obj, box }) => ({ obj, coverage: coverageOf(mark, box) }))
    .filter(({ coverage }) => coverage >= MIN_COVERAGE)
    .sort((a, b) => b.coverage - a.coverage)
  return beside?.obj
}

export const setCarrier = (mark: fabric.Object, carrier: fabric.Object | undefined): void => {
  const { markOf: _markOf, ...data } = mark.data ?? {}
  mark.data = carrier ? { ...data, markOf: carrier.data?.id } : data
}

// marks が、members のどれに載っているかを、いまの位置から決め直す。どれにも載っていないものは、
// ふつうの要素として並べる。大きなものから決めて、書き込みの中の書き込みも同じ要素に載せる
export const assignCarriers = (
  marks: fabric.Object[],
  members: fabric.Object[],
  boxOf: (obj: fabric.Object) => SceneBox
): void => {
  const targets = marks.filter(canBeMark)
  targets.forEach((mark) => setCarrier(mark, undefined))
  targets
    .map((mark) => ({ mark, box: boxOf(mark) }))
    .sort((a, b) => areaOf(b.box) - areaOf(a.box))
    .forEach(({ mark, box }) => {
      const others = members.filter((o) => o !== mark)
      setCarrier(mark, findCarrier(box, others, boxOf))
    })
}

// まとめてグループや部品にするものが、すべて書き込みのとき、載っている要素の ID
export const sharedCarrierId = (objects: fabric.Object[]): string | undefined => {
  const marked = objects.filter((o) => !isConnector(o))
  return marked.every((o) => o.data?.markOf) ? marked[0]?.data?.markOf : undefined
}

import type { fabric } from 'fabric'
import { walkObjects } from '../geometry/resize'

interface ObjectInternals {
  _removeCacheCanvas: () => void
}

// 要素と、その中の要素の状態を控え、元に戻すための関数を返す。
// 変形は値を新しいものに置き換えるだけで、その場では書き換えない。値の写しを戻せば、
// 計算し直したときの小さな誤差も出ず、始める前とまったく同じになる
export const captureObjects = (objects: fabric.Object[]): (() => void) => {
  const all = new Set<fabric.Object>()
  objects.forEach((obj) => walkObjects(obj, (o) => all.add(o)))
  const saved = [...all].map((obj) => ({ obj, fields: { ...obj } as Record<string, unknown> }))
  return () => {
    saved.forEach(({ obj, fields }) => {
      const current = obj as unknown as Record<string, unknown>
      Object.keys(current)
        .filter((key) => !(key in fields))
        .forEach((key) => delete current[key])
      Object.assign(obj, fields)
      // 途中の姿で描いた下描きは使い回さない
      ;(obj as unknown as ObjectInternals)._removeCacheCanvas()
      obj.dirty = true
    })
    saved.forEach(({ obj }) => obj.setCoords())
  }
}

import { fabric } from 'fabric'

const FADED_OPACITY = 0.25

type Predicate = (obj: fabric.Object) => boolean

const faded = new WeakSet<fabric.Object>()
const dimmers = new WeakMap<fabric.StaticCanvas, Predicate>()

// 要素の不透明度は変えずに、画面でだけ薄く見せる（保存データや履歴に残さないため）
export const setFaded = (obj: fabric.Object, isFaded: boolean): void => {
  if (isFaded) faded.add(obj)
  else faded.delete(obj)
}

// 条件に合う要素を、画面でだけ薄く見せる（グループの中を編集している間の、外側の要素など）
export const setDimmer = (canvas: fabric.StaticCanvas, predicate: Predicate | null): void => {
  if (predicate) dimmers.set(canvas, predicate)
  else dimmers.delete(canvas)
}

const isDimmed = (obj: fabric.Object): boolean =>
  faded.has(obj) || (!!obj.canvas && !obj.group && !!dimmers.get(obj.canvas)?.(obj))

// 書き出し用の画像など、薄表示を含めたくない描画に使う
export const withoutDimming = <T>(canvas: fabric.StaticCanvas, run: () => T): T => {
  const current = dimmers.get(canvas)
  dimmers.delete(canvas)
  try {
    return run()
  } finally {
    if (current) dimmers.set(canvas, current)
  }
}

let isInstalled = false

export const installFading = (): void => {
  if (isInstalled) return
  isInstalled = true
  const proto = fabric.Object.prototype as unknown as {
    _setOpacity: (ctx: CanvasRenderingContext2D) => void
  }
  const original = proto._setOpacity
  proto._setOpacity = function (this: fabric.Object, ctx) {
    original.call(this, ctx)
    if (isDimmed(this)) ctx.globalAlpha *= FADED_OPACITY
  }
}

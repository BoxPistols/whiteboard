import { fabric } from 'fabric'

const FADED_OPACITY = 0.25
const PIXEL_TOLERANCE = 0.01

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

interface CacheInternals {
  cacheTranslationX?: number
  cacheTranslationY?: number
  cacheWidth: number
  _getCacheCanvasDimensions: () => { x: number; y: number }
}

interface RenderInternals {
  _setOpacity: (ctx: CanvasRenderingContext2D) => void
  _updateCacheCanvas: () => boolean
}

// 端からの距離が、画素の境目からずれているか
const isOffPixel = (center: number | undefined, size: number): boolean => {
  if (center === undefined) return false
  const edge = center - size / 2
  return Math.abs(edge - Math.round(edge)) > PIXEL_TOLERANCE
}

let isInstalled = false

// 画面の見せ方についての、fabric の描画への追加
export const installRenderHooks = (): void => {
  if (isInstalled) return
  isInstalled = true
  const proto = fabric.Object.prototype as unknown as RenderInternals
  const { _setOpacity, _updateCacheCanvas } = proto

  proto._setOpacity = function (this: fabric.Object, ctx) {
    _setOpacity.call(this, ctx)
    if (isDimmed(this)) ctx.globalAlpha *= FADED_OPACITY
  }

  // 小さな要素は、大きさが変わっても、下描き（キャッシュ）の中心が計算し直されない。
  // 半画素ずれて線がにじむため、ずれていたら下描きを作り直させる
  proto._updateCacheCanvas = function (this: CacheInternals) {
    const { x, y } = this._getCacheCanvasDimensions()
    if (isOffPixel(this.cacheTranslationX, x) || isOffPixel(this.cacheTranslationY, y)) {
      this.cacheWidth = 0
    }
    return _updateCacheCanvas.call(this)
  }
}

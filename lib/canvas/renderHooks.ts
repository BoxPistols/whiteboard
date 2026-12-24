import { fabric } from 'fabric'

const FADED_OPACITY = 0.25
const PIXEL_TOLERANCE = 0.01
// これより点の多い線は、毎回描き直すより下描きを使い回す方が軽い
const COMPLEX_PATH_LENGTH = 40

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

// 画面でだけ薄く見せる分の濃さ（薄くしないときは 1）
export const getDimming = (obj: fabric.Object): number => (isDimmed(obj) ? FADED_OPACITY : 1)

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

interface CacheSize {
  x: number
  y: number
  capped?: boolean
}

interface CacheInternals {
  cacheTranslationX?: number
  cacheTranslationY?: number
  cacheWidth: number
  _getCacheCanvasDimensions: () => CacheSize
  _limitCacheSize: (size: CacheSize) => CacheSize
}

interface RenderInternals {
  objectCaching: boolean
  needsItsOwnCache: () => boolean
  _setOpacity: (ctx: CanvasRenderingContext2D) => void
  _updateCacheCanvas: () => boolean
}

// 端からの距離が、画素の境目からずれているか
const isOffPixel = (center: number | undefined, size: number): boolean => {
  if (center === undefined) return false
  const edge = center - size / 2
  return Math.abs(edge - Math.round(edge)) > PIXEL_TOLERANCE
}

// 手描きの長い線か。下描きの大きさの上限を超えるほど拡大したときは、ぼやけないよう直接描く
const isReusedPath = (obj: fabric.Object): boolean => {
  if (((obj as fabric.Path).path?.length ?? 0) <= COMPLEX_PATH_LENGTH) return false
  const internals = obj as unknown as CacheInternals
  return !internals._limitCacheSize(internals._getCacheCanvasDimensions()).capped
}

// 塗りと線、図形と文字の重なりが透けて見えないよう、1枚に描いてから薄くする必要があるか
const isTranslucent = (obj: fabric.Object): boolean =>
  obj.type !== 'image' && ((obj.opacity ?? 1) < 1 || isDimmed(obj))

let isInstalled = false

// 画面の見せ方についての、fabric の描画への追加
export const installRenderHooks = (): void => {
  if (isInstalled) return
  isInstalled = true
  const proto = fabric.Object.prototype as unknown as RenderInternals
  const { needsItsOwnCache, _setOpacity, _updateCacheCanvas } = proto

  // fabric は、すべての要素を下描き（キャッシュ）に描いてから画面に写す。
  // 要素が多いと重く、大きな要素は拡大するとぼやけるため、必要なものだけにする
  proto.objectCaching = false
  proto.needsItsOwnCache = function (this: fabric.Object) {
    return needsItsOwnCache.call(this) || isReusedPath(this) || isTranslucent(this)
  }
  // 小さな要素にも大きな下描きを用意しない
  ;(fabric as unknown as { minCacheSideLimit: number }).minCacheSideLimit = 1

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

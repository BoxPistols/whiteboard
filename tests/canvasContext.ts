import { afterEach, beforeEach, vi } from 'vitest'

// fabric は文字の幅を400pxの大きさで測り、実際の大きさに縮めて使う
const MEASURED_FONT_SIZE = 400

const createContext = () =>
  new Proxy(
    {
      // 文字の向きは、描画先の要素の属性から読み取られる
      canvas: { getAttribute: () => 'ltr', setAttribute: () => {} },
      // どの文字も、文字の大きさと同じ幅にして、結果を計算できるようにする
      measureText: (text: string) => ({ width: Array.from(text).length * MEASURED_FONT_SIZE }),
      setLineDash: (dash: unknown) => {
        if (!Array.isArray(dash)) throw new TypeError('配列ではない')
      },
    },
    { get: (target, key) => Reflect.get(target, key) ?? (() => {}), set: () => true }
  )

// テスト環境の canvas には描画の機能が無いため、何も描かない代役に差し替える
export const setupCanvasContext = (): void => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(createContext as never)
  })
  afterEach(() => vi.restoreAllMocks())
}

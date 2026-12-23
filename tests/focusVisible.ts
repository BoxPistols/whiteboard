import { vi } from 'vitest'

// jsdom は、キー操作で当たったフォーカスかを見分けられないため、どちらかに決めておく。
// テストの後に vi.restoreAllMocks() で戻す
export const mockFocusVisible = (isByKey: boolean): void => {
  const { matches } = Element.prototype
  vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector) {
    return selector === ':focus-visible' ? isByKey : matches.call(this, selector)
  })
}

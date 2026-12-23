import { act, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ScrollRow from '../ScrollRow'

// jsdom は配置を計算しないため、中身と入れ物の幅を決めておく
const renderRow = (contentWidth: number) => {
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(contentWidth)
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(200)
  const { container } = render(
    <ScrollRow>
      <button type="button">太字</button>
    </ScrollRow>
  )
  const row = container.querySelector('button')!.parentElement!
  row.scrollBy = vi.fn()
  const arrows = () => [...container.querySelectorAll<HTMLElement>('button[aria-hidden]')]
  const scrollTo = (left: number) =>
    act(() => {
      row.scrollLeft = left
      fireEvent.scroll(row)
    })
  return { row, arrows, scrollTo }
}

afterEach(() => vi.restoreAllMocks())

describe('横に送れる操作の並び', () => {
  it('入りきるときは、矢印を出さない', () => {
    expect(renderRow(200).arrows()).toHaveLength(0)
  })

  it('続きがある側にだけ矢印を出す', () => {
    const { arrows, scrollTo } = renderRow(300)
    expect(arrows()).toHaveLength(1)
    scrollTo(50)
    expect(arrows()).toHaveLength(2)
    scrollTo(100)
    expect(arrows()).toHaveLength(1)
  })

  it('中身を描き直さずに幅だけが変わったときも、調べ直す', () => {
    let notify = () => {}
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          notify = callback
        }
        observe() {}
        disconnect() {}
      }
    )
    const { arrows } = renderRow(200)
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(120)
    act(() => notify())
    expect(arrows()).toHaveLength(1)
    vi.unstubAllGlobals()
  })

  it('矢印を押すと、その方向へ送る', () => {
    const { row, arrows, scrollTo } = renderRow(300)
    fireEvent.click(arrows()[0])
    expect(row.scrollBy).toHaveBeenLastCalledWith({ left: 120 })
    scrollTo(100)
    fireEvent.click(arrows()[0])
    expect(row.scrollBy).toHaveBeenLastCalledWith({ left: -120 })
  })

  it('矢印は、キーと読み上げでは数えない', () => {
    const [arrow] = renderRow(300).arrows()
    expect(arrow).toHaveAttribute('tabindex', '-1')
  })
})

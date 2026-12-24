import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PANEL_LABELS } from '@/lib/editor/labels'
import { toggleAllPanels, togglePanel } from '@/lib/editor/panels'
import { useCanvasStore } from '@/lib/store'
import { mockFocusVisible } from '@/tests/focusVisible'
import Button from '../ui/Button'
import MenuButton from '../ui/MenuButton'
import SidePanel from '../SidePanel'

// ボードの左右のパネルと、右のパネルを開くボタン・メニュー
const Panels = () => {
  const { showLeftPanel, showRightPanel, leftPanelWidth, rightPanelWidth } = useCanvasStore()
  const { setLeftPanelWidth, setRightPanelWidth } = useCanvasStore.getState()
  return (
    <>
      {showLeftPanel && (
        <SidePanel side="left" label="左" width={leftPanelWidth} onResize={setLeftPanelWidth}>
          <Button>左の最初</Button>
        </SidePanel>
      )}
      {showRightPanel && (
        <SidePanel side="right" label="右" width={rightPanelWidth} onResize={setRightPanelWidth}>
          <Button>右の最初</Button>
          <Button>右の次</Button>
        </SidePanel>
      )}
      <Button onClick={() => togglePanel('right')}>右を開閉</Button>
      <MenuButton
        label="メニュー"
        getGroups={() => [[{ id: 'right', label: '右を開く' }]]}
        onSelect={() => togglePanel('right')}
      >
        …
      </MenuButton>
    </>
  )
}

const button = (name: string) => screen.getByRole('button', { name })
const setPanels = (isLeftOpen: boolean, isRightOpen: boolean) =>
  act(() => useCanvasStore.setState({ showLeftPanel: isLeftOpen, showRightPanel: isRightOpen }))

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  useCanvasStore.setState({
    showLeftPanel: false,
    showRightPanel: false,
    leftPanelWidth: 240,
    rightPanelWidth: 288,
  })
  render(<Panels />)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('パネルを開閉したときのフォーカス', () => {
  it('ボタンからキーで開くと中の最初の部品へ移り、中にいる間に閉じるとボタンへ戻る', async () => {
    const user = userEvent.setup()
    mockFocusVisible(true)
    act(() => button('右を開閉').focus())
    await user.keyboard('{Enter}')
    expect(button('右の最初')).toHaveFocus()

    act(() => button('右の次').focus())
    act(() => toggleAllPanels())
    expect(button('右を開閉')).toHaveFocus()
  })

  it('メニューからキーで開いたときも中へ移り、閉じるとメニューのボタンへ戻る', async () => {
    const user = userEvent.setup()
    mockFocusVisible(true)
    act(() => button('メニュー').focus())
    await user.keyboard('{Enter}')
    act(() => screen.getByRole('menuitem', { name: '右を開く' }).focus())
    await user.keyboard('{Enter}')
    expect(button('右の最初')).toHaveFocus()
    act(() => togglePanel('right'))
    expect(button('メニュー')).toHaveFocus()
  })

  it('ボードを操作している間に開いたときは、ボードに留まる', () => {
    act(() => toggleAllPanels())
    expect(button('左の最初')).toBeInTheDocument()
    expect(document.body).toHaveFocus()
    act(() => toggleAllPanels())
    expect(document.body).toHaveFocus()
  })

  it('左右をまとめて開いたときは、左の最初の部品へ移る', () => {
    mockFocusVisible(true)
    act(() => button('右を開閉').focus())
    act(() => toggleAllPanels())
    expect(button('左の最初')).toHaveFocus()
  })

  it('マウスで開いたときは、続けて押すキーがボードに効くよう、中へは移らない', async () => {
    await userEvent.click(button('右を開閉'))
    expect(button('右の最初')).toBeInTheDocument()
    expect(document.body).toHaveFocus()
  })
})

describe('パネルの幅のつまみ', () => {
  const edge = () => screen.getByRole('separator', { name: PANEL_LABELS.resize })
  const press = (key: string) => {
    // 選んでいる要素を動かすキーとしては使わせない
    expect(fireEvent.keyDown(edge(), { key })).toBe(false)
    return Number(edge().getAttribute('aria-valuenow'))
  }

  it('←→ で、境目が矢印の向きに 16px ずつ動く', () => {
    setPanels(true, false)
    expect(press('ArrowRight')).toBe(256)
    expect(press('ArrowLeft')).toBe(240)
    setPanels(false, true)
    expect(press('ArrowLeft')).toBe(304)
    expect(press('ArrowRight')).toBe(288)
  })

  it('範囲を超えず、その範囲を読み上げにも伝える', () => {
    setPanels(true, false)
    expect(press('ArrowLeft')).toBe(232)
    expect(edge()).toHaveAttribute('aria-valuemin', '232')
    expect(edge()).toHaveAttribute('aria-valuemax', '400')
  })

  it('マウスでつまんだ後は、フォーカスを残さない', async () => {
    setPanels(true, false)
    Object.assign(edge(), { setPointerCapture: vi.fn(), hasPointerCapture: () => false })
    act(() => edge().focus())
    await userEvent.click(edge())
    expect(document.body).toHaveFocus()
  })
})

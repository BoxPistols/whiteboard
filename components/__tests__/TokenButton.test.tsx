import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fabric } from 'fabric'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import TokenButton from '../properties/TokenButton'
import { LIGHT_CANVAS_BG } from '@/lib/slices/themeSlice'
import { useCanvasStore } from '@/lib/store'
import { createEmptyTokensData, TOKEN_LABELS } from '@/lib/tokens/tokenConstants'
import { withoutRemoved } from '@/lib/tokens/visibleTokens'
import { mockFocusVisible } from '@/tests/focusVisible'

const store = () => useCanvasStore.getState()
const names = () => withoutRemoved(store().tokensData).tokens.map((t) => t.name)
const button = () =>
  screen.getByRole('button', { name: new RegExp(`^${TOKEN_LABELS.bindToToken}`) })
const nameField = () => screen.queryByRole('textbox', { name: TOKEN_LABELS.name })

// 選んだ四角の、角丸の値からトークンを作る
const create = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(button())
  await user.click(screen.getByRole('menuitem', { name: TOKEN_LABELS.saveCurrent }))
}

describe('TokenButton（値をトークンに結び付けるボタン）', () => {
  beforeEach(() => {
    const canvas = new fabric.Canvas(null, { width: 800, height: 600 })
    // jsdom には 2D 描画が無いため、描画だけを無効にする
    canvas.renderAll = () => canvas
    canvas.requestRenderAll = () => canvas
    useCanvasStore.setState({
      fabricCanvas: canvas,
      theme: 'light',
      canvasBackground: LIGHT_CANVAS_BG,
      tokensData: createEmptyTokensData(),
    })
    const rect = new fabric.Rect({ width: 100, height: 50, rx: 6, data: { id: 'rect' } })
    canvas.add(rect)
    canvas.setActiveObject(rect)
    store().updateObjectProperty('opacity', 1)
    render(<TokenButton prop="cornerRadius" />)
  })
  afterEach(() => {
    vi.restoreAllMocks()
    useCanvasStore.setState({ fabricCanvas: null, tokensData: createEmptyTokensData() })
  })

  it('いまの値からトークンを作ると、その場で名前を付けられる', async () => {
    const user = userEvent.setup()
    await create(user)
    expect(nameField()).toHaveFocus()
    await user.keyboard('card{Enter}')
    expect(names()).toEqual(['radius/card'])
    expect(button()).toHaveTextContent('radius/card')
    // マウスで始めたときは、続けて押すキーがボードに効く
    expect(document.body).toHaveFocus()
  })

  it.each([
    ['Enter で終えた', 'card{Enter}'],
    ['Esc でやめた', '{Escape}'],
  ])('キーで始めたときは、%s後に、トークンのボタンへ戻る', async (_, keys) => {
    const user = userEvent.setup()
    mockFocusVisible(true)
    await create(user)
    await user.keyboard(keys)
    expect(nameField()).toBeNull()
    expect(button()).toHaveFocus()
  })

  it('作成を取り消してからやり直しても、名前の欄はまた開かない', async () => {
    const before = store().tokensData
    await create(userEvent.setup())
    const after = store().tokensData
    expect(nameField()).toBeInTheDocument()
    act(() => store().restoreTokens(before))
    expect(nameField()).toBeNull()
    act(() => store().restoreTokens(after))
    expect(button()).toHaveTextContent('radius/custom-1')
    expect(nameField()).toBeNull()
  })
})

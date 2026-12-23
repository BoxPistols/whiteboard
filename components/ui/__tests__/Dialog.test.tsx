import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Dialog from '../Dialog'
import PopoverButton from '../PopoverButton'
import TextInput from '../TextInput'

const show = () => {
  const onClose = vi.fn()
  const view = render(
    <Dialog
      title="ショートカット"
      onClose={onClose}
      footer={<button type="button">すべて元に戻す</button>}
    >
      <input aria-label="探す" />
      <button type="button" disabled>
        使えないボタン
      </button>
    </Dialog>
  )
  return { onClose, ...view }
}

const dialog = () => screen.getByRole('dialog', { name: 'ショートカット' })
const backdrop = () => dialog().parentElement!
const closeButton = () => screen.getByRole('button', { name: '閉じる' })
const lastButton = () => screen.getByRole('button', { name: 'すべて元に戻す' })

describe('Dialog（ボードの操作を止めて開く画面）', () => {
  // jsdom は配置を計算しないため、見えている要素として扱わせる
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockReturnValue(document.body)
  })
  afterEach(() => vi.restoreAllMocks())

  it('Esc で閉じる', async () => {
    const user = userEvent.setup()
    const { onClose } = show()
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('入力をやめる Esc では閉じず、次の Esc で閉じる', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(
      <Dialog title="ショートカット" onClose={onClose}>
        <TextInput label="名前" value="" onCommit={() => {}} />
      </Dialog>
    )
    await user.type(screen.getByLabelText('名前'), 'あ{Escape}')
    expect(onClose).not.toHaveBeenCalled()
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('閉じるボタンで閉じる', async () => {
    const user = userEvent.setup()
    const { onClose } = show()
    await user.click(closeButton())
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('背景を押すと閉じる', async () => {
    const user = userEvent.setup()
    const { onClose } = show()
    await user.click(backdrop())
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('中を押しても閉じない', async () => {
    const user = userEvent.setup()
    const { onClose } = show()
    await user.click(screen.getByLabelText('探す'))
    expect(onClose).not.toHaveBeenCalled()
  })

  it('中の文字をなぞって、背景の上で離しても閉じない', () => {
    const { onClose } = show()
    fireEvent.mouseDown(screen.getByLabelText('探す'))
    fireEvent.mouseUp(backdrop())
    // ブラウザは、押した所と離した所の共通の親で click を起こす
    fireEvent.click(backdrop())
    expect(onClose).not.toHaveBeenCalled()
  })

  it('最後まで Tab で進むと、外へ出ずに先頭へ戻る', async () => {
    const user = userEvent.setup()
    show()
    lastButton().focus()
    await user.tab()
    expect(closeButton()).toHaveFocus()
  })

  it('先頭から Shift+Tab で戻ると、外へ出ずに最後へ移る', async () => {
    const user = userEvent.setup()
    show()
    closeButton().focus()
    await user.tab({ shift: true })
    expect(lastButton()).toHaveFocus()
  })

  it('入力を Enter で終えた後の Tab は、先頭へ戻らず、続きから進む', async () => {
    const user = userEvent.setup()
    render(
      <Dialog title="ショートカット" onClose={() => {}}>
        <TextInput label="名前" value="" onCommit={() => {}} />
        <button type="button">次のボタン</button>
      </Dialog>
    )
    await user.type(screen.getByLabelText('名前'), 'あ{Enter}')
    expect(document.body).toHaveFocus()
    await user.tab()
    expect(screen.getByRole('button', { name: '次のボタン' })).toHaveFocus()
  })

  it('中から開いた小窓では、小窓の中を Tab で進む', async () => {
    const user = userEvent.setup()
    render(
      <Dialog title="ショートカット" onClose={() => {}}>
        <PopoverButton label="色" face="色">
          <button type="button">赤</button>
          <button type="button">青</button>
        </PopoverButton>
      </Dialog>
    )
    screen.getByRole('button', { name: '色' }).focus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('button', { name: '赤' })).toHaveFocus()
    await user.tab()
    expect(screen.getByRole('button', { name: '青' })).toHaveFocus()
  })

  it('外にフォーカスがあっても、Tab で中へ移る', async () => {
    const user = userEvent.setup()
    render(
      <>
        <button type="button">ボードのボタン</button>
        <button type="button">ボードの次のボタン</button>
      </>
    )
    show()
    screen.getByRole('button', { name: 'ボードのボタン' }).focus()
    await user.tab()
    expect(closeButton()).toHaveFocus()
  })

  it('開くと中へ移り、閉じると元の場所に戻る', () => {
    render(<button type="button">ボードのボタン</button>)
    const opener = screen.getByRole('button', { name: 'ボードのボタン' })
    opener.focus()
    const { unmount } = show()
    expect(closeButton()).toHaveFocus()
    unmount()
    expect(opener).toHaveFocus()
  })
})

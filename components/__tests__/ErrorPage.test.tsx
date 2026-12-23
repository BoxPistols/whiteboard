import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ErrorPage from '@/app/error'
import { CRASH_LABELS } from '@/lib/editor/labels'
import { keepUnsaved, onSaveStatusChange } from '@/lib/storage'

vi.mock('@/lib/storage', () => ({
  keepUnsaved: vi.fn(() => true),
  onSaveStatusChange: vi.fn(() => () => undefined),
}))

const reload = vi.fn()

describe('画面を表示できなかったときの案内', () => {
  beforeEach(() => {
    vi.stubGlobal('location', { reload })
    vi.mocked(keepUnsaved).mockReturnValue(true)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('描いた内容が残っていることを伝え、押すと開き直す', () => {
    render(<ErrorPage />)
    expect(screen.getByRole('alert')).toHaveTextContent(CRASH_LABELS.kept)
    fireEvent.click(screen.getByRole('button', { name: CRASH_LABELS.reopen }))
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('残せていない変更があるときは、全部残っているとは言わず、保存できたら直す', () => {
    vi.mocked(keepUnsaved).mockReturnValue(false)
    render(<ErrorPage />)
    expect(screen.getByRole('alert')).toHaveTextContent(CRASH_LABELS.partlyKept)
    vi.mocked(keepUnsaved).mockReturnValue(true)
    const [notify] = vi.mocked(onSaveStatusChange).mock.lastCall!
    act(() => notify('pages', null))
    expect(screen.getByRole('alert')).toHaveTextContent(CRASH_LABELS.kept)
  })
})

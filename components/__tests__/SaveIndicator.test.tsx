import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import MainMenu from '@/components/board/MainMenu'
import { FILE_LABELS, LOAD_LABELS, PANEL_LABELS, SAVE_LABELS } from '@/lib/editor/labels'
import type { SaveError } from '@/lib/storage'
import { useCanvasStore } from '@/lib/store'
import SaveIndicator from '../SaveIndicator'

const store = () => useCanvasStore.getState()
const finishSaving = (error: SaveError | null) => act(() => store().setSaveError('pages', error))
const card = () => screen.queryByRole('alert')
const mark = () => screen.queryByRole('button', { name: SAVE_LABELS.full.mark })
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

beforeEach(() =>
  useCanvasStore.setState({ saveErrors: {}, isSaveErrorClosed: false, loadNotice: null })
)

describe('保存の失敗の知らせ', () => {
  beforeEach(() => {
    render(<SaveIndicator />)
  })

  it('保存できている間は、何も出さない', () => {
    finishSaving(null)
    expect([card(), mark()]).toEqual([null, null])
  })

  it('閉じても小さな印が残り、押すと説明がもう一度出る', () => {
    finishSaving('full')
    expect(card()).toHaveTextContent(SAVE_LABELS.full.title)
    press(PANEL_LABELS.close)
    expect(card()).toBeNull()
    finishSaving('full')
    expect(card()).toBeNull()
    press(SAVE_LABELS.full.mark)
    expect(card()).toHaveTextContent(SAVE_LABELS.full.hint)
    expect(mark()).toBeNull()
  })

  it('保存できたら、説明も印も消える', () => {
    finishSaving('full')
    finishSaving(null)
    expect(card()).toBeNull()
    finishSaving('full')
    press(PANEL_LABELS.close)
    finishSaving(null)
    expect(mark()).toBeNull()
  })

  it('印が残っている間も、読み込みの問題は知らせる', () => {
    finishSaving('full')
    press(PANEL_LABELS.close)
    act(() => store().setLoadNotice('brokenPage'))
    expect(card()).toHaveTextContent(LOAD_LABELS.brokenPage.title)
    press(PANEL_LABELS.close)
    expect(card()).toBeNull()
    expect(mark()).toBeInTheDocument()
  })
})

describe('メニューのいちばん下の一言', () => {
  it('自動で保存していることを伝え、できていないときは、開いたままでもそのことに変わる', () => {
    render(<MainMenu />)
    press(FILE_LABELS.menu)
    expect(screen.getByRole('menu')).toHaveAccessibleDescription(FILE_LABELS.autoSave)
    finishSaving('blocked')
    expect(screen.getByRole('menu')).toHaveAccessibleDescription(SAVE_LABELS.blocked.mark)
  })
})

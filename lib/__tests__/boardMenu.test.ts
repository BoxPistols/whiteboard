import { fabric } from 'fabric'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setupCanvasContext } from '@/tests/canvasContext'
import { getBoardMenu } from '../commands/boardMenu'
import { PANEL_LABELS } from '../editor/labels'
import { useCanvasStore } from '../store'

const panelItem = () =>
  getBoardMenu(false)
    .flat()
    .find(({ id }) => id === 'togglePanels')?.label

const setScreen = (isWide: boolean) => vi.stubGlobal('matchMedia', () => ({ matches: isWide }))

setupCanvasContext()
beforeEach(() => useCanvasStore.setState({ fabricCanvas: new fabric.Canvas(null) }))
afterEach(() => {
  vi.unstubAllGlobals()
  useCanvasStore.setState({ showLeftPanel: false, showRightPanel: false, fabricCanvas: null })
})

describe('何も無い所で開くメニューの、パネルの項目', () => {
  it('狭い画面では、開くものの名前で出す', () => {
    setScreen(false)
    expect(panelItem()).toBe(PANEL_LABELS.board)
  })

  it('広い画面と、もう開いているときは、表示の切り替えとして出す', () => {
    setScreen(true)
    const label = panelItem()
    expect(label).toBeTruthy()
    expect(label).not.toBe(PANEL_LABELS.board)
    setScreen(false)
    useCanvasStore.setState({ showLeftPanel: true })
    expect(panelItem()).toBe(label)
  })
})

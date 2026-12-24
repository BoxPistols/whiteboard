import { useCanvasStore } from '../store'

export type PanelSide = 'left' | 'right'

// 左右にパネルを並べても、ボードを広く使える画面か。それより狭ければ、パネルは下から出す
export const WIDE_QUERY = '(min-width: 1024px) and (min-height: 500px)'

// マウス用の道具（手のひら・倍率・使い方）まで並べられる画面か。これより狭い窓と指の端末では、よく使う道具だけにする
export const ROOMY_QUERY = `${WIDE_QUERY}, (pointer: fine) and (min-width: 640px) and (min-height: 500px)`

export const isWideScreen = (): boolean => window.matchMedia(WIDE_QUERY).matches

export const isPanelOpen = (side: PanelSide): boolean => {
  const { showLeftPanel, showRightPanel } = useCanvasStore.getState()
  return side === 'left' ? showLeftPanel : showRightPanel
}

// 狭い画面で下から出すパネル。開くのは、左右のどちらか1つだけ
export const getOpenSheet = (): PanelSide | null =>
  isPanelOpen('right') ? 'right' : isPanelOpen('left') ? 'left' : null

export const setOpenSheet = (side: PanelSide | null): void =>
  useCanvasStore.setState({ showLeftPanel: side === 'left', showRightPanel: side === 'right' })

// 狭い画面では、パネルが文字の操作バーを隠すため、書いている文字を確定してから開く
const finishWriting = (): void => useCanvasStore.getState().commitEdits()

export const togglePanel = (side: PanelSide): void => {
  const isOpening = !isPanelOpen(side)
  if (isWideScreen()) {
    const key = side === 'left' ? 'showLeftPanel' : 'showRightPanel'
    useCanvasStore.setState({ [key]: isOpening })
    return
  }
  if (isOpening) finishWriting()
  setOpenSheet(isOpening ? side : null)
}

// 開いているパネルをすべて閉じる。1つも開いていなければ、開ける分だけ開く
export const toggleAllPanels = (): void => {
  const isOpening = !isPanelOpen('left') && !isPanelOpen('right')
  if (isOpening && !isWideScreen()) finishWriting()
  useCanvasStore.setState({
    showLeftPanel: isOpening && isWideScreen(),
    showRightPanel: isOpening,
  })
}

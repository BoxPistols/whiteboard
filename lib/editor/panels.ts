import { useCanvasStore } from '../store'

export type PanelSide = 'left' | 'right'

// 左右にパネルを並べても、ボードを広く使える画面か。それより狭ければ、パネルは下から出す
export const WIDE_QUERY = '(min-width: 1024px) and (min-height: 500px)'

export const isWideScreen = (): boolean => window.matchMedia(WIDE_QUERY).matches

export const isPanelOpen = (side: PanelSide): boolean => {
  const { showLeftPanel, showRightPanel } = useCanvasStore.getState()
  return side === 'left' ? showLeftPanel : showRightPanel
}

// パネルを開閉する。狭い画面では、開くのは左右のどちらか1つだけにする
export const togglePanel = (side: PanelSide): void => {
  const isOpening = !isPanelOpen(side)
  const key = side === 'left' ? 'showLeftPanel' : 'showRightPanel'
  const others = isWideScreen() ? {} : { showLeftPanel: false, showRightPanel: false }
  useCanvasStore.setState({ ...others, [key]: isOpening })
}

// 開いているパネルをすべて閉じる。1つも開いていなければ、開ける分だけ開く
export const toggleAllPanels = (): void => {
  const isOpening = !isPanelOpen('left') && !isPanelOpen('right')
  useCanvasStore.setState({
    showLeftPanel: isOpening && isWideScreen(),
    showRightPanel: isOpening,
  })
}

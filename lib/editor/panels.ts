import { panBy, toScreen } from '../canvas/viewport'
import { getSceneBox } from '../geometry/absolute'
import { useCanvasStore } from '../store'
import { getActiveTarget } from '../text/editingOwner'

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

// 選択中の要素が隠れていたら、見えている範囲の中央へ動かす
export const revealSelection = (): void => {
  const canvas = useCanvasStore.getState().fabricCanvas
  const target = getActiveTarget(canvas)
  if (!canvas || !target) return
  const box = getSceneBox(target)
  const { x: left, y: top } = toScreen(canvas, { x: box.left, y: box.top })
  const right = left + box.width * canvas.getZoom()
  const bottom = top + box.height * canvas.getZoom()
  const [width, height] = [canvas.getWidth(), canvas.getHeight()]
  if (left >= 0 && top >= 0 && right <= width && bottom <= height) return
  panBy(canvas, (width - left - right) / 2, (height - top - bottom) / 2)
}

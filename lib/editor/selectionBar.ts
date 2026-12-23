import { getFocusables } from '../dom/focus'

// 選んだ要素の操作を並べたバー。画面には1つだけ出る
export const SELECTION_BAR_ID = 'selection-bar'

const getFirstButton = (): HTMLElement | undefined => {
  const bar = document.getElementById(SELECTION_BAR_ID)
  return bar ? getFocusables(bar)[0] : undefined
}

export const canFocusSelectionBar = (): boolean => !!getFirstButton()

export const focusSelectionBar = (): void => getFirstButton()?.focus()

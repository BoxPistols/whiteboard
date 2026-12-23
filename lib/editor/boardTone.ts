import { isDarkColor, readRgba } from '../colorUtils'
import { getDefaultBackground } from '../slices/themeSlice'
import type { CanvasStore } from '../store'
import type { Theme } from './palette'

type BoardState = Pick<CanvasStore, 'theme' | 'canvasBackground'>

// いまのボードの色。まだ選んでいなければ、画面の明暗に合わせた初期色
export const getBoardColor = ({ canvasBackground, theme }: BoardState): string =>
  canvasBackground || getDefaultBackground(theme)

export const toneOf = (background: string): Theme => {
  const rgba = readRgba(background)
  return rgba && isDarkColor(rgba) ? 'dark' : 'light'
}

// 要素の色とトークンの値は、画面の明暗ではなく、いまのボードの色が明るいか暗いかで決める。
// 暗い画面のまま背景を白にしたときも、明るいボードとして読めるようにするため
export const getBoardTone = (state: BoardState): Theme => toneOf(getBoardColor(state))

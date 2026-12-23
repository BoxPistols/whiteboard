import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { applyCurrentStyles } from '@/lib/slices/componentHelpers'
import { getDefaultBackground } from '@/lib/slices/themeSlice'
import { useCanvasStore } from '@/lib/store'

// テーマ・背景色・デザイントークンの変更を、ボードの要素に反映する。
// 色の見え方だけを変えるため、履歴や自動保存は動かさない
export const useCanvasTheme = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    const { getState, subscribe } = useCanvasStore
    const applyBackground = () => {
      const { canvasBackground, theme, applyAutoInvertText } = getState()
      canvas.backgroundColor = canvasBackground || getDefaultBackground(theme)
      applyAutoInvertText()
      canvas.requestRenderAll()
    }
    const applyStyles = () => {
      applyCurrentStyles(getState, canvas)
      canvas.requestRenderAll()
    }
    applyBackground()
    return subscribe((state, previous) => {
      const isThemeChanged = state.theme !== previous.theme
      const isBackgroundChanged = state.canvasBackground !== previous.canvasBackground
      if (isThemeChanged || isBackgroundChanged) applyBackground()
      if (isThemeChanged || state.tokensData !== previous.tokensData) applyStyles()
    })
  }, [canvas])
}

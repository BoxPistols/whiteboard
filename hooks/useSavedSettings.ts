import { useEffect } from 'react'
import { useCanvasStore } from '@/lib/store'

// 前回の設定・部品・ページを読み込む（起動時に一度だけ）
export const useSavedSettings = () => {
  useEffect(() => {
    const state = useCanvasStore.getState()
    state.loadSavedTheme()
    state.loadSavedCanvasBackground()
    state.loadSavedGridSettings()
    state.loadSavedStyleDefaults()
    state.loadSavedAutoInvertText()
    state.loadSavedShortcuts()
    state.loadSavedNudgeAmount()
    state.loadSavedTokens()
    // ページの中のインスタンスを最新版に合わせられるよう、部品を先に読み込む
    void state
      .loadSavedComponents()
      .catch((e) => console.error('Failed to load components:', e))
      .then(state.initializePages)
  }, [])
}

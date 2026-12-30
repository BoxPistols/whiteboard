import { useEffect } from 'react'
import { createIdleTask } from '@/lib/canvas/idleTask'
import { VIEWS_STORAGE_KEY } from '@/lib/dom/storageKeys'
import { useCanvasStore } from '@/lib/store'
import { TOKENS_STORAGE_KEY } from '@/lib/tokens/tokenConstants'

const loadColors = () => {
  const state = useCanvasStore.getState()
  state.loadSavedTheme()
  state.loadSavedCanvasBackground()
}

const loadPreferences = () => {
  const state = useCanvasStore.getState()
  state.loadSavedGridSettings()
  state.loadSavedStyleDefaults()
  state.loadSavedAutoInvertText()
  state.loadSavedShortcuts()
  state.loadSavedNudgeAmount()
  state.loadSavedImageStyle()
}

// 前回の設定・トークン・部品・ページを読み込む。設定とトークンは、別のタブで変えたときにも読み直す
export const useSavedSettings = () => {
  useEffect(() => {
    const state = useCanvasStore.getState()
    loadColors()
    loadPreferences()
    state.loadSavedTokens()
    // ページの中のインスタンスを最新版に合わせられるよう、部品を先に読み込む
    void state
      .loadSavedComponents()
      .catch((e) => console.error('Failed to load components:', e))
      .then(state.initializePages)

    const reloadColors = createIdleTask(() => useCanvasStore.getState().fabricCanvas, loadColors)
    const handleStorage = ({ key }: StorageEvent) => {
      if (key === TOKENS_STORAGE_KEY) {
        state.loadSavedTokens()
        state.rebaseHistory()
      } else if (key !== VIEWS_STORAGE_KEY) {
        reloadColors.run()
        loadPreferences()
      }
    }
    window.addEventListener('storage', handleStorage)
    return () => {
      reloadColors.cancel()
      window.removeEventListener('storage', handleStorage)
    }
  }, [])
}

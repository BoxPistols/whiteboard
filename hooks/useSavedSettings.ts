import { useEffect } from 'react'
import { VIEWS_STORAGE_KEY } from '@/lib/editor/viewMemory'
import { useCanvasStore } from '@/lib/store'
import { TOKENS_STORAGE_KEY } from '@/lib/tokens/tokenConstants'

const loadPreferences = () => {
  const state = useCanvasStore.getState()
  state.loadSavedTheme()
  state.loadSavedCanvasBackground()
  state.loadSavedGridSettings()
  state.loadSavedStyleDefaults()
  state.loadSavedAutoInvertText()
  state.loadSavedShortcuts()
  state.loadSavedNudgeAmount()
}

// 前回の設定・トークン・部品・ページを読み込む。設定とトークンは、別のタブで変えたときにも読み直す
export const useSavedSettings = () => {
  useEffect(() => {
    const state = useCanvasStore.getState()
    loadPreferences()
    state.loadSavedTokens()
    // ページの中のインスタンスを最新版に合わせられるよう、部品を先に読み込む
    void state
      .loadSavedComponents()
      .catch((e) => console.error('Failed to load components:', e))
      .then(state.initializePages)

    const handleStorage = ({ key }: StorageEvent) => {
      if (key === TOKENS_STORAGE_KEY) {
        state.loadSavedTokens()
        // 取り消しで、別のタブの変更まで巻き戻さないようにする
        state.clearHistory()
        state.saveHistory()
      } else if (key !== VIEWS_STORAGE_KEY) {
        loadPreferences()
      }
    }
    window.addEventListener('storage', handleStorage)
    return () => window.removeEventListener('storage', handleStorage)
  }, [])
}

import type { StateCreator } from 'zustand'
import type { CanvasStore } from '../store'

export interface NoticeAction {
  label: string
  run: () => void
}

// 操作の結果を伝える、数秒で消える知らせ。
// 見落とすと困る失敗は、閉じるまで残る SaveIndicator に出す
export interface NoticeData {
  // 同じ文を続けて出したときも、別の知らせとして数え直す
  id: number
  text: string
  action?: NoticeAction
}

export interface NoticeSlice {
  notice: NoticeData | null
  showNotice: (text: string, action?: NoticeAction) => void
  hideNotice: () => void
  // 知らせに添えた操作を行う
  runNoticeAction: () => void
}

export const createNoticeSlice: StateCreator<CanvasStore, [], [], NoticeSlice> = (set, get) => ({
  notice: null,
  showNotice: (text, action) => set({ notice: { id: (get().notice?.id ?? 0) + 1, text, action } }),
  hideNotice: () => set({ notice: null }),
  runNoticeAction: () => {
    const { notice, commitEdits } = get()
    set({ notice: null })
    if (!notice?.action) return
    commitEdits()
    notice.action.run()
  },
})

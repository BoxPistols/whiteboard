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
  // 済むまで消さない（待っている間の知らせ）。出した側が hideNotice で消す
  isLasting?: boolean
}

export interface NoticeSlice {
  notice: NoticeData | null
  showNotice: (text: string, action?: NoticeAction, isLasting?: boolean) => void
  hideNotice: () => void
  // 知らせに添えた操作を行う
  runNoticeAction: () => void
}

export const createNoticeSlice: StateCreator<CanvasStore, [], [], NoticeSlice> = (set, get) => ({
  notice: null,
  showNotice: (text, action, isLasting) =>
    set({ notice: { id: (get().notice?.id ?? 0) + 1, text, action, isLasting } }),
  hideNotice: () => set({ notice: null }),
  runNoticeAction: () => {
    const { notice, commitEdits } = get()
    set({ notice: null })
    if (!notice?.action) return
    commitEdits()
    notice.action.run()
  },
})

import { useCallback, useEffect, useRef } from 'react'
import { useCanvasStore } from '@/lib/store'

// ページを替えてから一覧を閉じるまで待つ時間。この間に同じ行をもう一度押すと、名前を変える
const CLOSE_DELAY_MS = 300

// 一覧でページを選ぶ。ページは1回目ですぐに替え、一覧だけを、2回目が来ないと分かってから閉じる
export const usePageSelect = (onClose: () => void) => {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  // 閉じるのを待っているページと、2回目を押し始めたページ
  const waitingId = useRef<string | null>(null)
  const repeatedId = useRef<string | null>(null)

  // 一覧の中を押したら、続きの操作が終わるまで閉じない
  const holdOpen = useCallback(() => {
    clearTimeout(timer.current)
    repeatedId.current = waitingId.current
    waitingId.current = null
  }, [])

  // 続けて2回押したときは true を返す
  const select = (id: string, isByKey: boolean): boolean => {
    if (repeatedId.current === id) {
      repeatedId.current = null
      return true
    }
    useCanvasStore.getState().setCurrentPage(id)
    if (isByKey) {
      onClose()
      return false
    }
    waitingId.current = id
    timer.current = setTimeout(onClose, CLOSE_DELAY_MS)
    return false
  }
  return { select, holdOpen }
}

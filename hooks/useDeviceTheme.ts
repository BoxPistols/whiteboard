import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { isPointerActionActive, isPointerHeld } from '@/lib/canvas/pointerAction'
import { watchDeviceTheme } from '@/lib/slices/pageTheme'
import { useCanvasStore } from '@/lib/store'
import { getActiveEditor } from '@/lib/text/writing'

const RETRY_MS = 300

const isBusy = (canvas: fabric.Canvas): boolean =>
  isPointerHeld(canvas) || isPointerActionActive(canvas) || !!getActiveEditor(canvas)

// 開いている間に端末の明暗が変わったら、画面も変える。
// ボードの色を変えると、いまの状態を記録し直す。動かしている途中や書いている途中の状態を
// 記録すると、始める前に戻せなくなるため、終わるまで待つ
export const useDeviceTheme = () => {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const follow = () => {
      clearTimeout(timer)
      const { fabricCanvas, followDeviceTheme } = useCanvasStore.getState()
      if (fabricCanvas && isBusy(fabricCanvas)) timer = setTimeout(follow, RETRY_MS)
      else followDeviceTheme()
    }
    const unwatch = watchDeviceTheme(follow)
    return () => {
      clearTimeout(timer)
      unwatch()
    }
  }, [])
}

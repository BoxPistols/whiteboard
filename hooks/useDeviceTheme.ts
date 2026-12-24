import { useEffect } from 'react'
import { createIdleTask } from '@/lib/canvas/idleTask'
import { watchDeviceTheme } from '@/lib/slices/pageTheme'
import { useCanvasStore } from '@/lib/store'

// 開いている間に端末の明暗が変わったら、画面も変える
export const useDeviceTheme = () => {
  useEffect(() => {
    const { getState } = useCanvasStore
    const follow = createIdleTask(
      () => getState().fabricCanvas,
      () => getState().followDeviceTheme()
    )
    const unwatch = watchDeviceTheme(follow.run)
    return () => {
      follow.cancel()
      unwatch()
    }
  }, [])
}

import { useEffect, useRef, type RefObject } from 'react'

interface ReleaseTimer {
  // 指やボタンをすべて離してから、少したったら run を呼ぶ。待っている間にまた押したら、離してから数え直す
  start: (run: () => void) => void
  cancel: () => void
}

const createReleaseTimer = (delayMs: number): ReleaseTimer & { dispose: () => void } => {
  const pressed = new Set<number>()
  let pending: (() => void) | null = null
  let timer = 0

  const wait = () => {
    clearTimeout(timer)
    if (!pending || pressed.size > 0) return
    timer = window.setTimeout(() => {
      const run = pending
      pending = null
      run?.()
    }, delayMs)
  }
  const handleDown = (e: PointerEvent) => {
    // 離したことが知らされなかった指を、残さない
    if (e.isPrimary) pressed.clear()
    pressed.add(e.pointerId)
    wait()
  }
  const handleUp = (e: PointerEvent) => {
    pressed.delete(e.pointerId)
    wait()
  }
  const setPending = (run: (() => void) | null) => {
    pending = run
    wait()
  }

  window.addEventListener('pointerdown', handleDown, true)
  window.addEventListener('pointerup', handleUp, true)
  window.addEventListener('pointercancel', handleUp, true)
  return {
    start: setPending,
    cancel: () => setPending(null),
    dispose: () => {
      setPending(null)
      window.removeEventListener('pointerdown', handleDown, true)
      window.removeEventListener('pointerup', handleUp, true)
      window.removeEventListener('pointercancel', handleUp, true)
    },
  }
}

// 押した所に現れるものは、押し終えて少したってから出す（続けて押した2回目が、それに当たらないようにする）
export const useReleaseTimer = (delayMs: number): RefObject<ReleaseTimer | null> => {
  const ref = useRef<ReleaseTimer | null>(null)
  useEffect(() => {
    const timer = createReleaseTimer(delayMs)
    ref.current = timer
    return timer.dispose
  }, [delayMs])
  return ref
}

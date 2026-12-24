import { useEffect, useRef } from 'react'

// delay（ミリ秒）の後に1度だけ実行する。null の間は止めておき、戻ると始めから数え直す
export const useTimeout = (callback: () => void, delay: number | null) => {
  const callbackRef = useRef(callback)
  useEffect(() => {
    callbackRef.current = callback
  })
  useEffect(() => {
    if (delay === null) return
    const timer = setTimeout(() => callbackRef.current(), delay)
    return () => clearTimeout(timer)
  }, [delay])
}

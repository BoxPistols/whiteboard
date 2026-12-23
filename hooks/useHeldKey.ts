import { useEffect, useState } from 'react'
import { listenHeldKey } from '@/lib/dom/heldKeys'

// 修飾キーを押している間だけ true
export const useHeldKey = (key: 'Shift' | 'Alt'): boolean => {
  const [isHeld, setIsHeld] = useState(false)
  useEffect(() => listenHeldKey(key, setIsHeld), [key])
  return isHeld
}

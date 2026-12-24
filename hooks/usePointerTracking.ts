import { useEffect } from 'react'
import { trackPointer } from '@/lib/dom/pointer'

// マウスや指の状態を、ボードの操作から読めるようにする
export const usePointerTracking = () => {
  useEffect(trackPointer, [])
}

'use client'

import { useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useFollowPointer } from '@/hooks/useFollowPointer'
import type { PointerDrag } from '@/hooks/usePointerDrag'
import type { Point2D } from '@/lib/geometry/linear'

const VIEW_MARGIN = 8
// カーソルの先と、指の腹に隠れない距離
const CURSOR_GAP = 14
const FINGER_GAP = 36

interface DragGhostProps {
  drag: Pick<PointerDrag<unknown>, 'at' | 'isTouch'>
  // ポインターに重ねる。指定が無ければ、カーソルの右下か、指の上に出す
  isCentered?: boolean
  children: ReactNode
}

const clamp = (value: number, max: number): number =>
  Math.max(VIEW_MARGIN, Math.min(value, max - VIEW_MARGIN))

// つかんで動かしているものの写し。ポインターに付いて動く。
// 通り過ぎる所の見た目やカーソルが変わらないよう、画面全体を覆う
export default function DragGhost({ drag, isCentered = false, children }: DragGhostProps) {
  const ref = useRef<HTMLDivElement>(null)
  const placeAt = ({ x, y }: Point2D, { width, height }: { width: number; height: number }) => {
    if (isCentered) return { x: x - width / 2, y: y - height / 2 }
    const left = drag.isTouch ? x - width / 2 : x + CURSOR_GAP
    const top = drag.isTouch ? y - height - FINGER_GAP : y + CURSOR_GAP
    return {
      x: clamp(left, window.innerWidth - width),
      y: clamp(top, window.innerHeight - height),
    }
  }
  useFollowPointer(ref, drag.at, placeAt)

  return createPortal(
    <div aria-hidden="true" className="fixed inset-0 z-[100] cursor-grabbing select-none">
      <div
        ref={ref}
        className={`absolute left-0 top-0 w-max ${isCentered ? '' : 'max-w-[calc(100vw-16px)]'}`}
      >
        {children}
      </div>
    </div>,
    document.body
  )
}

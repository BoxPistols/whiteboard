'use client'

import type { fabric } from 'fabric'
import { useSelectionText } from '@/hooks/canvas/useSelectionText'

interface SelectionStatusProps {
  canvas: fabric.Canvas | null
}

// いま選んでいるものを、画面を見ずに使う人へ読み上げで伝える（目には見えない）
export default function SelectionStatus({ canvas }: SelectionStatusProps) {
  const text = useSelectionText(canvas)
  return (
    <p aria-live="polite" className="sr-only">
      {text}
    </p>
  )
}

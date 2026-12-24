'use client'

import { useRef } from 'react'
import { createPortal } from 'react-dom'
import { useFloating } from '@/hooks/useFloating'
import { useFocusedTip } from '@/hooks/useFocusedTip'
import { useHoveredTip } from '@/hooks/useHoveredTip'
import { useLongPressedTip } from '@/hooks/useLongPressedTip'
import type { TipAlign, TipSide } from './tip'

interface BubbleProps {
  target: HTMLElement
  // 指で押しているときは、指に隠れない上側に出す
  isTouch: boolean
}

// 名前はボタンの aria-label が伝えるため、読み上げからは外す
function Bubble({ target, isTouch }: BubbleProps) {
  const ref = useRef<HTMLDivElement>(null)
  const { tip, tipKeys, tipSide = 'top', tipAlign = 'center' } = target.dataset
  const style = useFloating(ref, () => target.getBoundingClientRect(), {
    side: isTouch ? 'top' : (tipSide as TipSide),
    align: tipAlign as TipAlign,
  })
  return createPortal(
    <div
      ref={ref}
      aria-hidden="true"
      style={style}
      className="pointer-events-none fixed z-[90] flex w-max max-w-[calc(100vw-16px)] items-center gap-2 rounded bg-ink px-2 py-1 text-xs text-panel shadow-float"
    >
      {tip}
      {tipKeys && (
        <kbd className="whitespace-nowrap font-sans opacity-70 touch:hidden">{tipKeys}</kbd>
      )}
    </div>,
    document.body
  )
}

// アイコンだけのボタンの、名前とキーの吹き出し。画面に1つだけ置き、tipProps の付いた部品のそばに出す。
// 小窓やパネルの中では切り取られるため、body の直下に作る
export default function Tooltip() {
  const longPressed = useLongPressedTip()
  const hovered = useHoveredTip()
  const focused = useFocusedTip()
  const target = longPressed ?? hovered ?? focused
  return target && <Bubble target={target} isTouch={!!longPressed} />
}

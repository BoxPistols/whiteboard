'use client'

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronRightIcon } from '@/components/icons'
import { keepBoardFocus } from '@/lib/dom/focus'

interface Overflow {
  isScrollable: boolean
  hasStart: boolean
  hasEnd: boolean
}

// 矢印の下になる範囲は見せず、その先で少しずつ現す
const FADE = { from: '1.75rem', to: '3rem' }
// 続きを出したときに、いま見えている端のボタンを少し残す割合
const STEP_RATIO = 0.6

interface ScrollArrowProps {
  side: 'start' | 'end'
  onScroll: () => void
}

// 続きがある側に出す矢印。キーと読み上げでは、ボタンへ移ると続きが出るため、数えない
function ScrollArrow({ side, onScroll }: ScrollArrowProps) {
  return (
    <button
      type="button"
      aria-hidden="true"
      tabIndex={-1}
      onMouseDown={keepBoardFocus}
      onClick={onScroll}
      className={`absolute inset-y-0 flex w-7 touch-manipulation items-center justify-center rounded-md text-sub hover:bg-hover hover:text-ink touch:w-11 ${
        side === 'start' ? 'left-0 rotate-180' : 'right-0'
      }`}
    >
      <ChevronRightIcon size={18} className="touch:ml-3" />
    </button>
  )
}

// 横に並べた操作。入りきらないときは指で送れ、続きがある側の端に矢印を出す（押しても送れる）
export default function ScrollRow({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [overflow, setOverflow] = useState<Overflow>({
    isScrollable: false,
    hasStart: false,
    hasEnd: false,
  })

  const update = () => {
    const row = ref.current
    if (!row) return
    const rest = row.scrollWidth - row.clientWidth
    const next = {
      isScrollable: rest > 1,
      hasStart: row.scrollLeft > 1,
      hasEnd: rest - row.scrollLeft > 1,
    }
    setOverflow((o) =>
      o.isScrollable === next.isScrollable &&
      o.hasStart === next.hasStart &&
      o.hasEnd === next.hasEnd
        ? o
        : next
    )
  }
  // 中身が変わるたびに調べ直す
  useLayoutEffect(update)

  const { isScrollable, hasStart, hasEnd } = overflow
  const mask = `linear-gradient(to right, transparent ${hasStart ? FADE.from : 0}, black ${hasStart ? FADE.to : 0}, black calc(100% - ${hasEnd ? FADE.to : '0rem'}), transparent calc(100% - ${hasEnd ? FADE.from : '0rem'}))`
  const scroll = (direction: 1 | -1) => {
    const row = ref.current
    row?.scrollBy({ left: direction * row.clientWidth * STEP_RATIO })
  }
  return (
    <div className="relative flex min-w-0">
      <div
        ref={ref}
        onScroll={update}
        style={isScrollable ? { maskImage: mask, WebkitMaskImage: mask } : undefined}
        // 入りきるときは切り取らない（フォーカスの枠が、上下で欠けるため）
        className={`flex min-w-0 items-center gap-0.5 ${
          isScrollable
            ? 'scrollbar-hide touch-pan-x scroll-px-12 overflow-x-auto motion-safe:scroll-smooth'
            : ''
        }`}
      >
        {children}
      </div>
      {hasStart && <ScrollArrow side="start" onScroll={() => scroll(-1)} />}
      {hasEnd && <ScrollArrow side="end" onScroll={() => scroll(1)} />}
    </div>
  )
}

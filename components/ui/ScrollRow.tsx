'use client'

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'

interface Overflow {
  isScrollable: boolean
  hasStart: boolean
  hasEnd: boolean
}

const FADE = 24

// 横に並べた操作。入りきらないときは指で送れ、続きがある側の端を薄くして知らせる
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
    // scrollWidth には、ボタンに添えた見えない説明の幅も入るため、並べたものの端で測る
    const { firstElementChild: first, lastElementChild: last } = row
    const width =
      first && last ? last.getBoundingClientRect().right - first.getBoundingClientRect().left : 0
    const rest = Math.round(width) - row.clientWidth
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
  const mask = `linear-gradient(to right, ${hasStart ? 'transparent' : 'black'}, black ${FADE}px, black calc(100% - ${FADE}px), ${hasEnd ? 'transparent' : 'black'})`
  return (
    <div
      ref={ref}
      onScroll={update}
      style={isScrollable ? { maskImage: mask, WebkitMaskImage: mask } : undefined}
      // 入りきるときは切り取らない（マウスを重ねたときの説明が、上にはみ出すため）
      className={`flex min-w-0 items-center gap-0.5 ${
        isScrollable ? 'scrollbar-hide touch-pan-x overflow-x-auto' : ''
      }`}
    >
      {children}
    </div>
  )
}

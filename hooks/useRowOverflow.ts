import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'

interface RowOverflow {
  isScrollable: boolean
  // 左側・右側に、まだ見えていない続きがある
  hasStart: boolean
  hasEnd: boolean
}

// 横に並べた中身が入りきっているか、どちらの側に続きがあるか。update は、送ったときに呼ぶ
export const useRowOverflow = (
  ref: RefObject<HTMLElement | null>
): RowOverflow & { update: () => void } => {
  const [overflow, setOverflow] = useState<RowOverflow>({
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
  const updateRef = useRef(update)
  // 中身が変わるたびに調べ直す
  useLayoutEffect(() => {
    updateRef.current = update
    update()
  })

  // パネルの開閉や端末の回転では、中身を描き直さずに幅だけが変わる
  useEffect(() => {
    const row = ref.current
    if (!row) return
    const observer = new ResizeObserver(() => updateRef.current())
    observer.observe(row)
    return () => observer.disconnect()
  }, [ref])

  return { ...overflow, update }
}

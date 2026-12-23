import { useEffect, useState } from 'react'

// 要素の幅。変わったら描き直す
export const useElementWidth = (element: HTMLElement): number => {
  const [width, setWidth] = useState(() => element.clientWidth)
  useEffect(() => {
    const observer = new ResizeObserver(() => setWidth(element.clientWidth))
    observer.observe(element)
    return () => observer.disconnect()
  }, [element])
  return width
}

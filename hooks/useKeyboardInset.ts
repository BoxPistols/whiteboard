import { useEffect } from 'react'

const VARIABLE = '--keyboard'

// 端末のキーボードが画面の下を覆っている高さを、CSS の変数で渡す
export const useKeyboardInset = () => {
  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return
    const root = document.documentElement
    const update = () => {
      const covered = window.innerHeight - viewport.height - viewport.offsetTop
      root.style.setProperty(VARIABLE, `${Math.max(0, Math.round(covered))}px`)
    }
    update()
    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    return () => {
      viewport.removeEventListener('resize', update)
      viewport.removeEventListener('scroll', update)
      root.style.removeProperty(VARIABLE)
    }
  }, [])
}

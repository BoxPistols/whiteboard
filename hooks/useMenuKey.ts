import { useEffect, useRef } from 'react'
import { isModalOpen } from '@/lib/editor/modals'

// ボードにいるときに押された、右クリックのキー（Shift+F10 も同じ）を受け取る。
// ボードにはフォーカスを受け取る要素が無く、contextmenu は画面の左上にあるものに届くため、window で受け取る
export const useMenuKey = (onPress: () => void): void => {
  const pressRef = useRef(onPress)
  useEffect(() => {
    pressRef.current = onPress
  })

  useEffect(() => {
    // キーで開いたことを示す値はブラウザごとに違うため、直前の操作で見分ける
    let isKey = false
    const handleKeyDown = (e: KeyboardEvent) => {
      // Shift などを押し続けると、右クリックの途中にも届く
      if (!e.repeat) isKey = true
    }
    const handlePress = () => {
      isKey = false
    }
    const handleContextMenu = (e: MouseEvent) => {
      // ボタンや入力欄にいるときは、その場所のメニューに任せる
      if (!isKey || document.activeElement !== document.body || isModalOpen()) return
      e.preventDefault()
      e.stopPropagation()
      pressRef.current()
    }
    window.addEventListener('keydown', handleKeyDown, true)
    window.addEventListener('pointerdown', handlePress, true)
    window.addEventListener('contextmenu', handleContextMenu, true)
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true)
      window.removeEventListener('pointerdown', handlePress, true)
      window.removeEventListener('contextmenu', handleContextMenu, true)
    }
  }, [])
}

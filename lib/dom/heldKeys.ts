// 1つの修飾キーを押しているかどうかを知らせる。窓を離れたときは、離した知らせが届かないため、離したことにする
export const listenHeldKey = (
  key: 'Shift' | 'Alt',
  onChange: (isHeld: boolean) => void
): (() => void) => {
  const handleKeyDown = (e: KeyboardEvent) => e.key === key && onChange(true)
  const handleKeyUp = (e: KeyboardEvent) => e.key === key && onChange(false)
  const release = () => onChange(false)
  window.addEventListener('keydown', handleKeyDown, true)
  window.addEventListener('keyup', handleKeyUp, true)
  window.addEventListener('blur', release)
  return () => {
    window.removeEventListener('keydown', handleKeyDown, true)
    window.removeEventListener('keyup', handleKeyUp, true)
    window.removeEventListener('blur', release)
  }
}

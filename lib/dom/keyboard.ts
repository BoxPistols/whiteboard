// 見える高さがこれより縮んでいたら、端末のキーボードが出ている（アドレスバーの伸び縮みでは、ここまで変わらない）
const KEYBOARD_MIN_HEIGHT = 100

export const isKeyboardOpen = (): boolean => {
  const viewport = window.visualViewport
  return !!viewport && window.innerHeight - viewport.height > KEYBOARD_MIN_HEIGHT
}

export const isMac = (): boolean =>
  typeof navigator !== 'undefined' && /mac|iphone|ipad|ipod/i.test(navigator.userAgent)

// Mac では ⌘、それ以外では Ctrl を押しているか（Mac の Ctrl+クリックは右クリックになるため分ける）
export const isCommandPressed = (e: Event): boolean => {
  const { metaKey, ctrlKey } = e as MouseEvent
  return isMac() ? !!metaKey : !!ctrlKey
}

// ⌘ か Ctrl を押しているか（吸い付きを止めるときなど、どの端末でもどちらでもよい操作に使う）
export const isMetaOrCtrlHeld = (e: Event): boolean => {
  const { metaKey, ctrlKey } = e as MouseEvent
  return metaKey || ctrlKey
}

// 指で操作する端末か（Tailwind の touch: と同じ条件）
export const TOUCH_QUERY = '(pointer: coarse)'

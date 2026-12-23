// Safari では、変換を確定した Enter だけが、変換の終わった後に、この番号で届く
const IME_KEY_CODE = 229

// 日本語などの変換に使っているキーか。この間のキーで、入力を終えたり、ほかへ移ったりしない
export const isImeKey = (e: KeyboardEvent): boolean => e.isComposing || e.keyCode === IME_KEY_CODE

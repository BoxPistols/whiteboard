import { fabric } from 'fabric'

const CUT_KEY_CODE = 88

// fabric 5 は、⌘X のキーを離したときに cut を呼ぶが、その関数が無く例外になる。
// 切り取りはブラウザの入力欄が行うため、呼び出しだけを外す
export const installEditingKeys = (): void => {
  const keysMap: Record<number, string> = fabric.IText.prototype.ctrlKeysMapUp
  const { [CUT_KEY_CODE]: _cut, ...keys } = keysMap
  fabric.IText.prototype.ctrlKeysMapUp = keys
}

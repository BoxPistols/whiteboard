// ボタンの読み上げの名前は「文字の大きさ: 16」のように、いまの値が付く。値によらず、名前で探す
export const named = (name: string): RegExp => new RegExp(`^${name}(: .*)?$`)

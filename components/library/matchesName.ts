// 全角と半角、大文字と小文字、ひらがなとカタカナの違いを無視する。
// 変換を確定する前の「ぼたん」でも、「ボタン」が見つかるようにする
const fold = (text: string): string =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))

// 日本語を打つ途中で末尾に残る、打ちかけのローマ字（「ぼｔ」の「ｔ」）。
// 含めて探すと、1文字打つたびに「見つかりません」が点滅する
const PENDING_ROMAJI = /(^|[^ａ-ｚ])[ａ-ｚ]{1,2}$/

export const matchesName = (name: string, query: string): boolean =>
  fold(name).includes(fold(query.trim().replace(PENDING_ROMAJI, '$1')))

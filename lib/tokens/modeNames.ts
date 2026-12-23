import { MODE_DARK, MODE_LIGHT } from './tokenConstants'
import type { ModeId } from './tokenTypes'

// 「Light mode」「ダークテーマ」のように、明暗の名前に添える言葉
const EXTRA_WORDS = /mode|theme|モード|テーマ/gi

// 明るさの言葉を含んでいても、明るさの名前ではないもの
const OTHER_WORDS = /ハイライト|[不透説照証発]明|明朝/

// 英語は言葉の単位で見分ける（highlight や today を、明るさの名前と取り違えない）
const MODE_WORDS: [ModeId, RegExp][] = [
  [MODE_LIGHT, /\b(light|day)\b|ライト|明/gi],
  [MODE_DARK, /\b(dark|night)\b|ダーク|暗/gi],
]

// lightMode や light_mode のようにつながった言葉を分ける
const splitWords = (name: string): string =>
  name
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(EXTRA_WORDS, ' ')
    .replace(/[_\d]/g, ' ')

// 名前が指す明るさ。両方を含む名前と、どちらも含まない名前は null
export const recognizeMode = (name: string): ModeId | null => {
  const words = splitWords(name).replace(OTHER_WORDS, ' ')
  const [found, ...rest] = MODE_WORDS.filter(([, pattern]) => words.search(pattern) >= 0)
  return found && rest.length === 0 ? found[0] : null
}

// 明るさを表す言葉を除いた、残りの名前（brand/light は brand）
export const withoutModeWords = (name: string): string =>
  MODE_WORDS.reduce((rest, [, pattern]) => rest.replace(pattern, ' '), splitWords(name))
    .replace(/[\s/.\-()（）:：]+/g, ' ')
    .trim()

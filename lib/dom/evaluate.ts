const UNIT = /(px|%|°)$/i
const NUMBER = /^(\d+\.?\d*|\.\d+)/

// 数値欄に打たれた「120」「40*2」「(40+8)/2」などを計算する。読み取れなければ null。
// 日本語入力のままの全角の数字や記号も受け付ける
export const evaluate = (raw: string): number | null => {
  const source = raw
    .normalize('NFKC')
    .replace(/\s+/g, '')
    .replace(UNIT, '')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/[−ー]/g, '-')
  let index = 0

  const readFactor = (): number => {
    const char = source[index]
    if (char === '-' || char === '+') {
      index += 1
      return char === '-' ? -readFactor() : readFactor()
    }
    if (char === '(') {
      index += 1
      const value = readSum()
      if (source[index] !== ')') return NaN
      index += 1
      return value
    }
    const match = NUMBER.exec(source.slice(index))
    if (!match) return NaN
    index += match[0].length
    return Number(match[0])
  }
  const readProduct = (): number => {
    let value = readFactor()
    while (source[index] === '*' || source[index] === '/') {
      const isTimes = source[index] === '*'
      index += 1
      const next = readFactor()
      value = isTimes ? value * next : value / next
    }
    return value
  }
  const readSum = (): number => {
    let value = readProduct()
    while (source[index] === '+' || source[index] === '-') {
      const isPlus = source[index] === '+'
      index += 1
      const next = readProduct()
      value = isPlus ? value + next : value - next
    }
    return value
  }

  const result = readSum()
  return index === source.length && Number.isFinite(result) ? result : null
}

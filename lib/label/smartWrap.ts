import { fabric } from 'fabric'

// 行頭に置かない文字（句読点・閉じ括弧・小書き文字・長音など）
const NO_LINE_START =
  /^[、。，．・：；？！゛゜ヽヾゝゞ々ー）］｝」』】〉》〕,.:;?!)\]}%’”ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ…]$/
// 行末に置かない文字（開き括弧）
const NO_LINE_END = /^[（［｛「『【〈《〔([{‘“]$/
// 途中で折り返さない、ひと続きの文字（英数字と単語内の記号）
const WORD_CHAR = /^[A-Za-z0-9À-ɏ_'’@#$&/\-.]$/

// 書記素の並びを、折り返してよい単位にまとめる
export const toWrapUnits = (graphemes: string[]): string[][] => {
  const units: string[][] = []
  graphemes.forEach((char, i) => {
    const prev = graphemes[i - 1]
    const isWord = prev !== undefined && WORD_CHAR.test(prev) && WORD_CHAR.test(char)
    const isGlued =
      prev !== undefined && prev !== ' ' && (NO_LINE_START.test(char) || NO_LINE_END.test(prev))
    if (units.length > 0 && (isWord || isGlued)) units[units.length - 1].push(char)
    else units.push([char])
  })
  return units
}

interface TextboxInternals {
  splitByGrapheme: boolean
  dynamicMinWidth: number
  _getWidthOfCharSpacing: () => number
  _measureWord: (word: string[], lineIndex: number, offset: number) => number
  _wrapLine: (
    line: string,
    lineIndex: number,
    desiredWidth: number,
    reservedSpace?: number
  ) => string[][]
}

const graphemeSplit = (text: string): string[] =>
  (fabric.util.string as unknown as { graphemeSplit: (text: string) => string[] }).graphemeSplit(
    text
  )

// 折り返さずに書いたときの幅。折り返しの判定と同じ測り方をして、ずれによる意図しない改行を防ぐ
export const measureUnwrappedWidth = (textbox: fabric.Textbox): number => {
  const internals = textbox as unknown as TextboxInternals
  const widths = (textbox.text ?? '')
    .split('\n')
    .map((line) =>
      toWrapUnits(graphemeSplit(line)).reduce((sum, u) => sum + internals._measureWord(u, 0, 0), 0)
    )
  return Math.max(0, ...widths)
}

// 書いた長さに合わせた幅。limit より長い文は、その幅で折り返す
export const measureAutoWidth = (textbox: fabric.Textbox, limit: number): number =>
  Math.min(limit, Math.ceil(measureUnwrappedWidth(textbox)) + 1)

let isInstalled = false

// 日本語は文字単位、英単語は単語単位で折り返す。
// fabric は「単語単位（日本語が折り返さない）」か「文字単位（英単語が途中で切れる）」しか選べない
export const installSmartWrap = (): void => {
  if (isInstalled) return
  isInstalled = true
  const proto = fabric.Textbox.prototype as unknown as TextboxInternals
  const original = proto._wrapLine
  proto._wrapLine = function (this: TextboxInternals, line, lineIndex, desiredWidth, reserved = 0) {
    if (!this.splitByGrapheme) return original.call(this, line, lineIndex, desiredWidth, reserved)
    const limit = desiredWidth - reserved
    const spacing = this._getWidthOfCharSpacing()
    const lines: string[][] = []
    let current: string[] = []
    let width = 0
    let offset = 0
    let widest = 0
    const push = (chars: string[], charsWidth: number) => {
      // 行末に来た空白は、はみ出しても次の行へ送らない
      const isSpace = chars.length === 1 && chars[0] === ' '
      if (current.length > 0 && width + charsWidth - spacing > limit && !isSpace) {
        lines.push(current)
        current = []
        width = 0
      }
      current.push(...chars)
      width += charsWidth
    }
    toWrapUnits(graphemeSplit(line)).forEach((unit) => {
      const unitWidth = this._measureWord(unit, lineIndex, offset)
      if (unitWidth <= limit) {
        push(unit, unitWidth)
        offset += unit.length
        widest = Math.max(widest, unitWidth)
        return
      }
      // 1行に収まらない長い単語（URLなど）は、文字単位で折り返す
      unit.forEach((char) => {
        const charWidth = this._measureWord([char], lineIndex, offset)
        push([char], charWidth)
        offset += 1
        widest = Math.max(widest, charWidth)
      })
    })
    lines.push(current)
    if (widest + reserved > this.dynamicMinWidth) {
      this.dynamicMinWidth = widest - spacing + reserved
    }
    return lines
  }
}

import type { fabric } from 'fabric'
import { getActiveEditor } from './writing'

export type HistoryStep = 'undo' | 'redo'

// 書いている文字に、元に戻す分・やり直す分があるか
export type InputSteps = Record<HistoryStep, boolean>

interface InputState {
  value: string
  start: number
  end: number
}

interface InputHistory {
  getSteps: () => InputSteps
  apply: (step: HistoryStep) => boolean
}

const OFFSETS: Record<HistoryStep, number> = { undo: -1, redo: 1 }
const NO_STEPS: InputSteps = { undo: false, redo: false }
// これより間を空けずに打った分は、1回でまとめて戻す
const RUN_GAP_MS = 500
const MAX_STATES = 100

const histories = new WeakMap<HTMLTextAreaElement, InputHistory>()

const readState = ({ value, selectionStart, selectionEnd }: HTMLTextAreaElement): InputState => ({
  value,
  start: selectionStart,
  end: selectionEnd,
})

// 入力欄に打った内容の履歴。ブラウザの履歴（execCommand）は、画面のすべての欄で共通のため、
// 書いた後にパネルの数値を変えていると、そちらを先に戻してしまう
const createHistory = (textarea: HTMLTextAreaElement): InputHistory => {
  let states = [readState(textarea)]
  let index = 0
  // 打つ直前の状態
  let before: InputState | null = null
  let lastType = ''
  let lastAt = -Infinity
  let isComposing = false
  let isApplying = false

  // 直前と続けて打った分か。変換は、確定するまでを1つに数える
  const isSameRun = (type: string): boolean => {
    if (index === 0 || type !== lastType) return false
    if (isComposing) return true
    const isMoved = !!before && (before.start !== before.end || before.end !== states[index].end)
    return !isMoved && performance.now() - lastAt < RUN_GAP_MS
  }

  const record = (type: string): void => {
    const state = readState(textarea)
    if (state.value === states[index].value) return
    const isContinued = isSameRun(type)
    // 戻したときのカーソルは、打つ直前の位置にする
    if (!isContinued && before) states[index] = { ...before, value: states[index].value }
    states = [...states.slice(0, isContinued ? index : index + 1), state].slice(-MAX_STATES)
    index = states.length - 1
    lastType = type
    lastAt = performance.now()
    // 変換をやめたときなど、元の文に戻っていれば、打たなかったことにする
    if (index === 0 || state.value !== states[index - 1].value) return
    states.pop()
    index -= 1
    lastType = ''
  }

  textarea.addEventListener('beforeinput', () => {
    before = readState(textarea)
  })
  textarea.addEventListener('compositionstart', () => {
    isComposing = true
    lastType = ''
  })
  textarea.addEventListener('compositionend', () => {
    isComposing = false
    lastType = ''
  })
  // fabric が変わったことを知らせるより先に、控えを済ませる
  textarea.addEventListener(
    'input',
    (e) => {
      if (!isApplying) record((e as InputEvent).inputType ?? '')
      before = null
    },
    true
  )

  return {
    getSteps: () => ({ undo: index > 0, redo: index < states.length - 1 }),
    apply: (step) => {
      // 変換の途中なら、確定してから戻す
      if (isComposing) textarea.blur()
      textarea.focus({ preventScroll: true })
      const next = states[index + OFFSETS[step]]
      if (!next) return false
      index += OFFSETS[step]
      lastType = ''
      isApplying = true
      textarea.value = next.value
      textarea.setSelectionRange(next.start, next.end)
      textarea.dispatchEvent(new Event('input'))
      isApplying = false
      return true
    },
  }
}

export const trackInputHistory = (textarea: HTMLTextAreaElement): void => {
  histories.set(textarea, createHistory(textarea))
}

const getHistory = (canvas: fabric.Canvas): InputHistory | undefined => {
  const textarea = getActiveEditor(canvas)?.hiddenTextarea
  return textarea && histories.get(textarea)
}

export const getInputSteps = (canvas: fabric.Canvas): InputSteps =>
  getHistory(canvas)?.getSteps() ?? NO_STEPS

// 書いている文字を、入力を続けたまま1つ戻す・やり直す。戻すものが無ければ false を返す
export const stepInput = (canvas: fabric.Canvas, step: HistoryStep): boolean =>
  getHistory(canvas)?.apply(step) ?? false

import type { fabric } from 'fabric'
import { captureStyle, type StyleSnapshot } from './styleSnapshot'
import { getActiveEditor } from './writing'

type HistoryStep = 'undo' | 'redo'

// 書いている文字に、元に戻す分・やり直す分があるか
export type InputSteps = Record<HistoryStep, boolean>

interface TextState {
  value: string
  start: number
  end: number
}

interface InputState extends TextState {
  style: StyleSnapshot
}

interface InputHistory {
  getSteps: () => InputSteps
  apply: (step: HistoryStep) => boolean
  applyLatest: () => boolean
  recordStyle: () => void
}

const OFFSETS: Record<HistoryStep, number> = { undo: -1, redo: 1 }
const NO_STEPS: InputSteps = { undo: false, redo: false }
const STYLE_TYPE = 'style'
// これより間を空けずに打った分や、色を選びながら変えた分は、1回でまとめて戻す
const RUN_GAP_MS = 500
const MAX_STATES = 100

const histories = new WeakMap<HTMLTextAreaElement, InputHistory>()

const readText = ({ value, selectionStart, selectionEnd }: HTMLTextAreaElement): TextState => ({
  value,
  start: selectionStart,
  end: selectionEnd,
})

const isSame = (a: InputState, b: InputState): boolean =>
  a.value === b.value && a.style.key === b.style.key

// 書いている間に打った内容と、変えた書式の履歴。ブラウザの履歴（execCommand）は、画面のすべての欄で
// 共通のため、書いた後にパネルの数値を変えていると、そちらを先に戻してしまう
const createHistory = (
  textarea: HTMLTextAreaElement,
  readStyle: () => StyleSnapshot
): InputHistory => {
  let states: InputState[] = [{ ...readText(textarea), style: readStyle() }]
  let index = 0
  // 打つ直前の状態
  let before: TextState | null = null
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

  const record = (type: string, style: StyleSnapshot): void => {
    const state = { ...readText(textarea), style }
    if (isApplying || isSame(state, states[index])) return
    const isContinued = isSameRun(type)
    // 戻したときのカーソルは、打つ直前の位置にする
    if (!isContinued && before) {
      states[index] = { ...states[index], start: before.start, end: before.end }
    }
    states = [...states.slice(0, isContinued ? index : index + 1), state].slice(-MAX_STATES)
    index = states.length - 1
    lastType = type
    lastAt = performance.now()
    // 変換をやめたときなど、元に戻っていれば、変えなかったことにする
    if (index === 0 || !isSame(state, states[index - 1])) return
    states.pop()
    index -= 1
    lastType = ''
  }

  textarea.addEventListener('beforeinput', () => {
    before = readText(textarea)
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
      record((e as InputEvent).inputType ?? '', states[index].style)
      before = null
    },
    true
  )

  const show = (nextIndex: number): boolean => {
    textarea.focus({ preventScroll: true })
    const current = states[index]
    const next = states[nextIndex]
    if (!next) return false
    index = nextIndex
    lastType = ''
    isApplying = true
    // 書式だけを戻すときは、カーソルを動かさない
    if (next.value !== current.value) {
      textarea.value = next.value
      textarea.setSelectionRange(next.start, next.end)
      textarea.dispatchEvent(new Event('input'))
    }
    if (next.style.key !== current.style.key) next.style.restore()
    isApplying = false
    return true
  }

  return {
    getSteps: () => ({ undo: index > 0, redo: index < states.length - 1 }),
    apply: (step) => {
      // 変換の途中なら、確定してから戻す
      if (isComposing) textarea.blur()
      return show(index + OFFSETS[step])
    },
    applyLatest: () => index < states.length - 1 && show(states.length - 1),
    recordStyle: () => record(STYLE_TYPE, readStyle()),
  }
}

export const trackInputHistory = (canvas: fabric.Canvas, editor: fabric.IText): void => {
  const textarea = editor.hiddenTextarea
  if (!textarea) return
  histories.set(
    textarea,
    createHistory(textarea, () => captureStyle(canvas, editor))
  )
}

const getHistory = (canvas: fabric.Canvas): InputHistory | undefined => {
  const textarea = getActiveEditor(canvas)?.hiddenTextarea
  return textarea && histories.get(textarea)
}

export const getInputSteps = (canvas: fabric.Canvas): InputSteps =>
  getHistory(canvas)?.getSteps() ?? NO_STEPS

// 書いている途中で書式を変えたことを控える
export const recordStyleStep = (canvas: fabric.Canvas): void => getHistory(canvas)?.recordStyle()

// 書いている文字を、入力を続けたまま1つ戻す・やり直す。戻すものが無ければ false を返す
export const stepInput = (canvas: fabric.Canvas, step: HistoryStep): boolean =>
  getHistory(canvas)?.apply(step) ?? false

// 戻した分をすべてやり直し、最後に打った内容にする。やり直す分が無ければ false を返す
export const applyLatestInput = (canvas: fabric.Canvas): boolean =>
  getHistory(canvas)?.applyLatest() ?? false

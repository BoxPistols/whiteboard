import type { fabric } from 'fabric'
import { boxToScreen, panBy } from '../canvas/viewport'
import { isKeyboardOpen } from '../dom/keyboard'
import { getSceneBox, type SceneBox } from '../geometry/absolute'
import type { Point2D } from '../geometry/linear'
import { alignInput, getCaretBox } from '../text/caret'
import { getActiveTarget } from '../text/editingOwner'
import { getActiveEditor } from '../text/writing'
import { getClearArea } from './reveal'

// 書いている所と、画面の左右の端・上下の道具との間に空ける距離
const SIDE_MARGIN = 16
const LINE_MARGIN = 8
// 戻した後に、選んでいる要素の端が隠れてもよい幅。文字は横に切れると読めないため、横は小さくする
const HIDDEN_LIMIT: Point2D = { x: 8, y: 40 }
const ZERO: Point2D = { x: 0, y: 0 }

// 横か縦の、どちらか一方の範囲
interface Span {
  start: number
  end: number
}

interface Area {
  x: Span
  y: Span
}

export interface WritingView {
  // 書き始めたときに呼ぶ
  begin: () => void
  // 書いている要素の全体と、カーソルのある行を、見える所へ出す
  showStart: () => void
  // カーソルのある行を、見える所へ出す
  showCaret: () => void
  // キーボードのために動かした分を戻す
  putBack: () => void
  // 動かした分を、戻さないことにする
  forget: () => void
}

const areaOf = ({ left, top, width, height }: SceneBox): Area => ({
  x: { start: left, end: left + width },
  y: { start: top, end: top + height },
})

const isLarger = (a: Span, b: Span): boolean => a.end - a.start > b.end - b.start

// span を room の中へ入れるために動かす量。入りきらなければ、始まりをそろえる
const shiftInto = (span: Span, room: Span): number =>
  span.start < room.start || isLarger(span, room)
    ? room.start - span.start
    : Math.min(0, room.end - span.end)

// 動かすと span が hidden より多く隠れるなら、隠れない所までに抑える
const limitShift = (shift: number, span: Span, room: Span, hidden: number): number => {
  const slacks = [room.start - span.start, room.end - span.end]
  const limit = shift > 0 ? Math.max(0, ...slacks) : Math.min(0, ...slacks)
  return Math.abs(shift) - Math.abs(limit) <= hidden ? shift : limit
}

const getRoom = (canvas: fabric.Canvas): Area => {
  const { left, top, right, bottom } = getClearArea(canvas)
  return {
    x: { start: left + SIDE_MARGIN, end: right - SIDE_MARGIN },
    y: { start: top + LINE_MARGIN, end: bottom - LINE_MARGIN },
  }
}

// カーソルが画面の中にあって、浮かせた道具にも隠れていないか
const isCaretVisible = (canvas: fabric.Canvas, { left, top, height }: SceneBox): boolean => {
  const isInside =
    left >= 0 && left < canvas.getWidth() && top >= 0 && top + height <= canvas.getHeight()
  if (!isInside) return false
  const board = canvas.getElement().getBoundingClientRect()
  const front = document.elementFromPoint(board.left + left, board.top + top + height / 2)
  return !front?.closest('[data-overlay]')
}

// 書いている所がいつも見えるように、ボードを動かす。
// 端末のキーボードのために動かした分は覚えておき、書き終えたら戻せるようにする
export const createWritingView = (canvas: fabric.Canvas): WritingView => {
  const getPosition = (): number[] => [...(canvas.viewportTransform ?? [])]
  let moved = ZERO
  // 最後に動かした後の表示位置。これと違えば、使う人が画面を動かしている
  let last = getPosition()
  let isTouched = false
  let selection: Span = { start: 0, end: 0 }

  const checkTouched = (): void => {
    const position = getPosition()
    if (position.every((value, i) => value === last[i])) return
    moved = ZERO
    last = position
    isTouched = true
  }

  const move = (x: number, y: number): void => {
    if (!x && !y) return
    panBy(canvas, x, y)
    last = getPosition()
    if (isKeyboardOpen()) moved = { x: moved.x + x, y: moved.y + y }
    const editor = getActiveEditor(canvas)
    if (editor) alignInput(editor)
  }

  // カーソルのある位置。範囲を選んでいるときは、動かした側の端
  const getCaretPosition = (editor: fabric.IText): number | null => {
    const { selectionStart: start = 0, selectionEnd: end = 0 } = editor
    const before = selection
    selection = { start, end }
    if (start === end) return end
    const isAll = start === 0 && end === editor.text?.length
    if (isAll || (start !== before.start && end !== before.end)) return null
    return start === before.start ? end : start
  }

  const showCaret = (): void => {
    const editor = getActiveEditor(canvas)
    const position = editor && getCaretPosition(editor)
    if (!editor || position === null) return
    checkTouched()
    const box = boxToScreen(canvas, getCaretBox(editor, position))
    if (!isKeyboardOpen() && isCaretVisible(canvas, box)) return
    const [caret, room] = [areaOf(box), getRoom(canvas)]
    // 文字の全体が画面の幅に収まるなら、行の端まで見せる
    const text = areaOf(boxToScreen(canvas, getSceneBox(editor)))
    const x = isLarger(text.x, room.x) ? caret.x : text.x
    move(shiftInto(x, room.x), shiftInto(caret.y, room.y))
  }

  const showStart = (): void => {
    checkTouched()
    const target = getActiveEditor(canvas) && getActiveTarget(canvas)
    if (!target || isTouched) return
    if (isKeyboardOpen()) {
      const [{ x, y }, room] = [areaOf(boxToScreen(canvas, getSceneBox(target))), getRoom(canvas)]
      move(
        isLarger(x, room.x) ? 0 : shiftInto(x, room.x),
        // 下が隠れる分だけ上げる。大きな要素は、上端が見える所までにとどめる
        Math.min(0, Math.max(room.y.start - y.start, room.y.end - y.end))
      )
    }
    showCaret()
  }

  const putBack = (): void => {
    checkTouched()
    const { x, y } = moved
    moved = ZERO
    const target = getActiveTarget(canvas)
    if (!target) return move(-x, -y)
    // 選んでいる要素が隠れない所まで戻す
    const box = areaOf(boxToScreen(canvas, getSceneBox(target)))
    const { left, top, right, bottom } = getClearArea(canvas)
    move(
      limitShift(-x, box.x, { start: left, end: right }, HIDDEN_LIMIT.x),
      limitShift(-y, box.y, { start: top, end: bottom }, HIDDEN_LIMIT.y)
    )
  }

  return {
    begin: () => {
      checkTouched()
      isTouched = false
    },
    showStart,
    showCaret,
    putBack,
    forget: () => {
      moved = ZERO
    },
  }
}

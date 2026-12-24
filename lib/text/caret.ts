import { fabric } from 'fabric'
import { boxOfPoints, type SceneBox } from '../geometry/absolute'

interface CaretInternals {
  cursorOffsetCache: object
  _getCursorBoundaries: (
    position: number
  ) => Record<'left' | 'top' | 'leftOffset' | 'topOffset', number>
  updateTextareaPosition: () => void
}

const internalsOf = (editor: fabric.IText) => editor as unknown as CaretInternals

// position 番目の文字の前に出るカーソルの範囲（ボードの座標）
export const getCaretBox = (editor: fabric.IText, position: number): SceneBox => {
  const internals = internalsOf(editor)
  // fabric は、前に調べた位置の結果を使い回す
  internals.cursorOffsetCache = {}
  const { left, top, leftOffset, topOffset } = internals._getCursorBoundaries(position)
  internals.cursorOffsetCache = {}
  const height = editor.getHeightOfLine(editor.get2DCursorLocation(position).lineIndex)
  const matrix = editor.calcTransformMatrix()
  const pointAt = (y: number) =>
    fabric.util.transformPoint(new fabric.Point(left + leftOffset, top + topOffset + y), matrix)
  return boxOfPoints([pointAt(0), pointAt(height)])
}

// 見えない入力欄をカーソルに重ね直す。変換の候補は、この入力欄のそばに出る
export const alignInput = (editor: fabric.IText): void => {
  if (editor.hiddenTextarea) internalsOf(editor).updateTextareaPosition()
}

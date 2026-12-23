import { fabric } from 'fabric'
import { getNodeKey } from '../components/nodePaths'
import { getOutline, isInsideOutline } from '../connectors/connectorGeometry'
import type { Point2D } from '../geometry/linear'
import {
  canHaveLabel,
  createLabel,
  fitLabel,
  getLabelCenterY,
  labelTextOptions,
  setLabelHidden,
} from '../label/shapeLabel'
import { useCanvasStore } from '../store'
import { setEditingOwner } from './editingOwner'
import { fitTextWidth } from './textObject'
import { isTextObject } from './textTypes'

interface EditorInternals {
  mouseMoveHandler: (e: fabric.IEvent) => void
  onDeselect: (options: unknown) => boolean | void
  calcTextHeight: () => number
}

// 図形の中の文字を編集している間の控え。node は文字を持つ要素、owner は選択の対象になる要素
// （ふつうは同じもの。部品のインスタンスの中では、owner がインスタンス）
export interface TextSession {
  editor: fabric.Textbox
  node: fabric.Object
  owner: fabric.Object
}

const COPIED_TEXT_PROPS = [
  'width',
  'fontSize',
  'fontFamily',
  'fontWeight',
  'fontStyle',
  'fill',
  'textAlign',
  'lineHeight',
  'charSpacing',
  'underline',
  'linethrough',
] as const

const sessions = new WeakMap<fabric.Canvas, TextSession>()

const internalsOf = (editor: fabric.Object) => editor as unknown as EditorInternals

export const getTextSession = (canvas: fabric.Canvas): TextSession | null =>
  sessions.get(canvas) ?? null

// 文字を持てる要素か（グループとインスタンスは、中の要素ごとに編集する）
export const isTextEditable = (obj: fabric.Object | null | undefined): obj is fabric.Object =>
  isTextObject(obj) || canHaveLabel(obj)

// 入力欄が反応する範囲。図形の余白をクリックしても、入力を続けられるようにする
export const isInsideTextSession = (session: TextSession, point: Point2D): boolean =>
  isTextObject(session.node) ? false : isInsideOutline(getOutline(session.node), point)

// 入力欄を、文字が描かれている場所にぴったり重ねる
const placeEditor = ({ editor, node }: TextSession): void => {
  const { angle, scaleX, scaleY, translateX, translateY } = fabric.util.qrDecompose(
    node.calcTransformMatrix() as number[]
  ) as Record<'angle' | 'scaleX' | 'scaleY' | 'translateX' | 'translateY', number>
  // 図形自身の拡大率は文字に掛からないため、親の分だけを使う
  const isText = isTextObject(node)
  const kx = isText ? scaleX : scaleX / (node.scaleX || 1)
  const ky = isText ? scaleY : scaleY / (node.scaleY || 1)
  const offset = isText ? 0 : getLabelCenterY(node, internalsOf(editor).calcTextHeight()) * ky
  const rad = (angle * Math.PI) / 180
  editor.set({ angle, scaleX: kx, scaleY: ky })
  editor.setPositionByOrigin(
    new fabric.Point(translateX - Math.sin(rad) * offset, translateY + Math.cos(rad) * offset),
    'center',
    'center'
  )
  editor.setCoords()
}

const createEditor = (node: fabric.Object): fabric.Textbox => {
  const options = isTextObject(node)
    ? {
        ...Object.fromEntries(COPIED_TEXT_PROPS.map((key) => [key, node[key]])),
        splitByGrapheme: node.type === 'textbox',
        data: { isAutoWidth: node.type !== 'textbox' || !!node.data?.isAutoWidth },
      }
    : labelTextOptions(node, createLabel(node))
  const text = isTextObject(node) ? (node.text ?? '') : createLabel(node).text
  return new fabric.Textbox(text, {
    ...options,
    originX: 'center',
    originY: 'center',
    minWidth: 1,
    excludeFromExport: true,
    hasControls: false,
    hasBorders: false,
    lockMovementX: true,
    lockMovementY: true,
    objectCaching: false,
  } as fabric.ITextboxOptions)
}

// 図形や部品の中の文字は、その場に重ねた入力欄で編集し、終わったら書き戻す
const editInPlace = (
  canvas: fabric.Canvas,
  node: fabric.Object,
  owner: fabric.Object,
  isSelectAll: boolean
): void => {
  const isInInstance = owner !== node
  const dataBefore = node.data
  if (!isTextObject(node)) node.data = { ...node.data, label: createLabel(node) }
  const editor = createEditor(node)
  const session: TextSession = { editor, node, owner }
  const textBefore = editor.text ?? ''
  let isLeaving = false

  const handleChange = () => {
    if (!isInInstance && node.data?.label) {
      node.data = { ...node.data, label: { ...node.data.label, text: editor.text ?? '' } }
      fitLabel(node, internalsOf(editor).calcTextHeight())
    }
    if (isTextObject(node)) fitTextWidth(editor)
    else placeEditor(session)
    canvas.requestRenderAll()
  }

  const handleExit = () => {
    const text = editor.text ?? ''
    const isChanged = text !== textBefore
    // 入力欄を取り外すと選択が外れて isLeaving が立つため、その前の状態で判断する
    const isSelectingOwner = !isLeaving
    // fabric が続けて出すイベントは、入力欄を対象にしたものなので、先に取り外して止める
    canvas.off('mouse:move', internalsOf(editor).mouseMoveHandler)
    canvas.remove(editor)
    sessions.delete(canvas)
    setLabelHidden(node, false)
    if (!isChanged) node.data = dataBefore
    if (isSelectingOwner) canvas.setActiveObject(owner)
    canvas.requestRenderAll()
    if (!isChanged) return
    const key = isInInstance ? getNodeKey(owner, node) : null
    if (key) useCanvasStore.getState().setInstanceOverride(key, { text }, owner.data?.id)
    else canvas.fire('object:modified', { target: owner })
  }

  // 別の場所をクリックして終わったときは、クリックした先の選択を優先する
  const { onDeselect } = internalsOf(editor)
  internalsOf(editor).onDeselect = (options) => {
    isLeaving = true
    return onDeselect.call(editor, options)
  }
  editor.on('changed', handleChange)
  editor.on('editing:exited', handleExit)

  sessions.set(canvas, session)
  setEditingOwner(editor, owner)
  setLabelHidden(node, true)
  canvas.add(editor)
  placeEditor(session)
  canvas.setActiveObject(editor)
  editor.enterEditing()
  if (isSelectAll) editor.selectAll()
  canvas.requestRenderAll()
}

const editTextObject = (canvas: fabric.Canvas, obj: fabric.IText, isSelectAll: boolean): void => {
  if (canvas.getActiveObject() !== obj) canvas.setActiveObject(obj)
  if (!obj.isEditing) obj.enterEditing()
  if (isSelectAll) obj.selectAll()
  canvas.requestRenderAll()
}

// 入力中の要素（重ねた入力欄か、文字だけの要素）
export const getActiveEditor = (canvas: fabric.Canvas): fabric.IText | null => {
  const active = canvas.getActiveObject()
  return isTextObject(active) && active.isEditing ? active : null
}

// 入力を終えて、内容を確定する
export const stopTextEditing = (canvas: fabric.Canvas): void => {
  getActiveEditor(canvas)?.exitEditing()
}

// 文字の編集を始める。instance を渡すと、その中の node を上書きとして編集する
export const startTextEditing = (
  canvas: fabric.Canvas,
  node: fabric.Object,
  { instance, isSelectAll = true }: { instance?: fabric.Object; isSelectAll?: boolean } = {}
): boolean => {
  if (!isTextEditable(node)) return false
  if (getTextSession(canvas)?.node === node) return true
  stopTextEditing(canvas)
  if (!instance && isTextObject(node)) editTextObject(canvas, node, isSelectAll)
  else editInPlace(canvas, node, instance ?? node, isSelectAll)
  return true
}

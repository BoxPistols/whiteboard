import { fabric } from 'fabric'
import { getNodeKey } from '../components/nodePaths'
import { getOutline, isInsideOutline } from '../connectors/connectorGeometry'
import { isLinearObject, type Point2D } from '../geometry/linear'
import { getLineLabelArea, isOverLineLabel } from '../label/lineLabel'
import {
  canHaveLabel,
  createLabel,
  fitLabel,
  fitLabelWidth,
  getLabelCenterY,
  labelTextOptions,
  markDirty,
  removeLabel,
  setLabelEditor,
} from '../label/shapeLabel'
import { useCanvasStore } from '../store'
import { setEditingOwner } from './editingOwner'
import { fitTextWidth } from './textObject'
import { isTextObject } from './textTypes'
import { getActiveEditor, stopTextEditing } from './writing'

// 書いている文字のすぐ外を押しても、書き続けられるようにする範囲（画面上の px）。
// 置いたばかりの文字は幅が無く、同じ所をもう一度押すと外れやすい。指はそれより大きくずれる
const WRITING_MARGIN_PX = 6
const TOUCH_WRITING_MARGIN_PX = 24

interface EditorInternals {
  mouseMoveHandler: (e: fabric.IEvent) => void
  onDeselect: (options: unknown) => boolean | void
  calcTextHeight: () => number
}

// 図形の中や線の上の文字を編集している間の控え。node は文字を持つ要素、owner は選択の対象になる要素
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
export const isInsideTextSession = ({ node }: TextSession, point: Point2D): boolean => {
  if (isTextObject(node)) return false
  return isLinearObject(node)
    ? isOverLineLabel(node, point)
    : isInsideOutline(getOutline(node), point)
}

// いま書いている文字を押したことになる位置か
export const isPressingEditor = (canvas: fabric.Canvas, e: Event): boolean => {
  const editor = getActiveEditor(canvas)
  if (!editor) return false
  const point = canvas.getPointer(e)
  const session = getTextSession(canvas)
  if (session && isInsideTextSession(session, point)) return true
  const margin = ('touches' in e ? TOUCH_WRITING_MARGIN_PX : WRITING_MARGIN_PX) / canvas.getZoom()
  const outline = getOutline(editor)
  const halfWidth = outline.halfWidth + margin
  const halfHeight = outline.halfHeight + margin
  return isInsideOutline({ ...outline, halfWidth, halfHeight }, point)
}

interface TextPlacement {
  center: Point2D
  angle: number
  scaleX: number
  scaleY: number
}

// 文字が描かれている場所と向き。図形の中の文字は図形と一緒に傾き、線の上の文字はいつも水平になる。
// 図形自身の拡大率は文字に掛からないため、親の分だけを使う
const getTextPlacement = (node: fabric.Object, textHeight: number): TextPlacement => {
  const area = getLineLabelArea(node)
  if (area) return { center: area.center, angle: 0, scaleX: area.scale, scaleY: area.scale }
  const { angle, scaleX, scaleY, translateX, translateY } = fabric.util.qrDecompose(
    node.calcTransformMatrix() as number[]
  ) as Record<'angle' | 'scaleX' | 'scaleY' | 'translateX' | 'translateY', number>
  if (isTextObject(node)) {
    return { center: { x: translateX, y: translateY }, angle, scaleX, scaleY }
  }
  const kx = scaleX / (node.scaleX || 1)
  const ky = scaleY / (node.scaleY || 1)
  const offset = getLabelCenterY(node, textHeight) * ky
  const rad = (angle * Math.PI) / 180
  const center = {
    x: translateX - Math.sin(rad) * offset,
    y: translateY + Math.cos(rad) * offset,
  }
  return { center, angle, scaleX: kx, scaleY: ky }
}

// 入力欄を、文字が描かれている場所にぴったり重ねる
const placeEditor = ({ editor, node }: TextSession): void => {
  const { center, ...plane } = getTextPlacement(node, internalsOf(editor).calcTextHeight())
  editor.set(plane)
  editor.setPositionByOrigin(new fabric.Point(center.x, center.y), 'center', 'center')
  editor.setCoords()
}

const createEditor = (node: fabric.Object): fabric.Textbox => {
  const options = isTextObject(node)
    ? {
        ...Object.fromEntries(COPIED_TEXT_PROPS.map((key) => [key, node[key]])),
        splitByGrapheme: node.type === 'textbox',
        data: {
          isAutoWidth: node.type !== 'textbox' || !!node.data?.isAutoWidth,
          wrapWidth: node.data?.wrapWidth,
        },
      }
    : labelTextOptions(node, createLabel(node))
  const text = isTextObject(node) ? (node.text ?? '') : createLabel(node).text
  const editor = new fabric.Textbox(text, {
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
  fitLabelWidth(node, editor)
  return editor
}

// 図形の中・線の上・部品の中の文字は、その場に重ねた入力欄で編集し、終わったら書き戻す
const editInPlace = (
  canvas: fabric.Canvas,
  node: fabric.Object,
  owner: fabric.Object,
  isSelectAll: boolean
): void => {
  const overrideKey = owner === node ? null : getNodeKey(owner, node)
  const overrideBefore = overrideKey ? owner.data?.overrides?.[overrideKey]?.text : undefined
  const hadLabel = !!node.data?.label
  if (!isTextObject(node)) node.data = { ...node.data, label: createLabel(node) }
  const editor = createEditor(node)
  const session: TextSession = { editor, node, owner }
  const textBefore = editor.text ?? ''
  let isLeaving = false
  let isRewritten = false

  const setOverride = (key: string, text: string | undefined) =>
    useCanvasStore.getState().setInstanceOverride(key, { text }, owner.data?.id)

  // 途中で閉じられても残るよう、書くたびに要素へ書き戻す（部品の中では、置いた先での変更として残す）
  const handleChange = () => {
    const text = editor.text ?? ''
    if (overrideKey) {
      isRewritten = true
      setOverride(overrideKey, text)
    } else if (node.data?.label) {
      node.data = { ...node.data, label: { ...node.data.label, text } }
      fitLabel(node, internalsOf(editor).calcTextHeight())
    }
    if (isTextObject(node)) fitTextWidth(editor)
    else fitLabelWidth(node, editor)
    placeEditor(session)
    markDirty(node)
    canvas.requestRenderAll()
  }

  // 書いている途中で書式を変えたら、入力欄にもすぐに反映する
  const handleStyleChange = ({ target }: fabric.IEvent) => {
    if (target !== node || !node.data?.label) return
    editor.set(labelTextOptions(node, node.data.label))
    handleChange()
  }

  const handleExit = () => {
    const text = editor.text ?? ''
    const isChanged = text !== textBefore
    // 入力欄を取り外すと選択が外れて isLeaving が立つため、その前の状態で判断する
    const isSelectingOwner = !isLeaving
    // fabric が続けて出すイベントは、入力欄を対象にしたものなので、先に取り外して止める
    canvas.off('mouse:move', internalsOf(editor).mouseMoveHandler)
    canvas.off('object:modified', handleStyleChange)
    canvas.remove(editor)
    sessions.delete(canvas)
    setLabelEditor(node, null)
    // 何も書かなかった要素や、文字を消した線に、書式だけを残さない
    if (!text.trim() && (!hadLabel || isLinearObject(node))) removeLabel(node)
    if (isSelectingOwner) canvas.setActiveObject(owner)
    canvas.requestRenderAll()
    if (isChanged) canvas.fire('object:modified', { target: owner })
    // 書き直して元の文に戻したときは、変更として残さない
    else if (overrideKey && isRewritten) setOverride(overrideKey, overrideBefore)
  }

  // 別の場所をクリックして終わったときは、クリックした先の選択を優先する
  const { onDeselect } = internalsOf(editor)
  internalsOf(editor).onDeselect = (options) => {
    isLeaving = true
    return onDeselect.call(editor, options)
  }
  editor.on('changed', handleChange)
  editor.on('editing:exited', handleExit)
  canvas.on('object:modified', handleStyleChange)

  sessions.set(canvas, session)
  setEditingOwner(editor, owner)
  setLabelEditor(node, editor)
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

// 文字の編集を始める。instance を渡すと、その中の node を上書きとして編集する。
// いま書いている文字なら、終わらせずに続ける（空のまま終えると、置いた文字ごと無くなるため）
export const startTextEditing = (
  canvas: fabric.Canvas,
  node: fabric.Object,
  { instance, isSelectAll = true }: { instance?: fabric.Object; isSelectAll?: boolean } = {}
): boolean => {
  const session = getTextSession(canvas)
  if (session && [session.editor, session.node, session.owner].includes(node)) return true
  if (!isTextEditable(node)) return false
  if (getActiveEditor(canvas) !== node) stopTextEditing(canvas)
  if (!instance && isTextObject(node)) editTextObject(canvas, node, isSelectAll)
  else editInPlace(canvas, node, instance ?? node, isSelectAll)
  return true
}

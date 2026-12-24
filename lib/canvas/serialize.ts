import { fabric } from 'fabric'
import type { SerializedObject } from '../editor/objectGraph'
import { rerouteAll } from '../connectors/connectors'
import { withClosedGroups } from '../groups/groupEditing'
import { CANVAS_SERIALIZE_PROPS } from './serializeProps'

export interface SerializedCanvas {
  objects: SerializedObject[]
  [key: string]: unknown
}

// 書き出す数に残す小数の桁数。fabric の標準の2桁では、縮めた写真の倍率（0.045 など）が丸まり、
// 開き直したり取り消したりするたびに大きさが変わる
const FRACTION_DIGITS = 6

export const installFractionDigits = (): void => {
  fabric.Object.NUM_FRACTION_DIGITS = FRACTION_DIGITS
}

// 文字の入力中だけ fabric が書き換えている設定
const EDITING_PROPS = ['selectable', 'hasControls', 'lockMovementX', 'lockMovementY'] as const

interface EditingText {
  isEditing?: boolean
  _savedProps?: Record<string, unknown>
}

// 文字の入力中に書き換わっている設定を、入力前の値に戻して書き出す
const restoreEditingProps = (objects: fabric.Object[], nodes: SerializedObject[]): void =>
  objects
    .filter((o) => !o.excludeFromExport)
    .forEach((obj, i) => {
      const node = nodes[i]
      if (node?.objects) restoreEditingProps((obj as fabric.Group).getObjects(), node.objects)
      const { isEditing, _savedProps: saved } = obj as EditingText
      if (!node || !isEditing || !saved) return
      EDITING_PROPS.forEach((key) => {
        node[key] = saved[key]
      })
    })

// 画面の状態を保存用のデータにする。保存・履歴・書き出しは、すべてこの関数を通す。
// 編集途中の一時的な状態（文字の入力中、開いたグループ、描きかけの図形）は含めない
export const serializeCanvas = (canvas: fabric.Canvas): SerializedCanvas => {
  rerouteAll(canvas)
  return withClosedGroups(canvas, () => {
    const json = canvas.toJSON(CANVAS_SERIALIZE_PROPS) as unknown as SerializedCanvas
    restoreEditingProps(canvas.getObjects?.() ?? [], json.objects ?? [])
    return json
  })
}

export const stringifyCanvas = (canvas: fabric.Canvas): string =>
  JSON.stringify(serializeCanvas(canvas))

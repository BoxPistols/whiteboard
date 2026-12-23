import { fabric } from 'fabric'
import type { SerializedCanvas } from '../canvas/serialize'
import { CANVAS_SERIALIZE_PROPS } from '../canvas/serializeProps'
import { migrateCanvasJson } from '../label/legacySticky'
import type { Page } from '../storeHelpers'
import { enliven, type SerializedObject } from './objectGraph'

const isEmptyText = ({ type, text }: SerializedObject): boolean =>
  type === 'textbox' && typeof text === 'string' && !text.trim()

// ページの内容を読み取る。文字列として壊れているときは例外を投げる
export const parsePage = ({ canvasData }: Page): SerializedObject[] => {
  if (!canvasData) return []
  const { objects } = JSON.parse(canvasData) as Partial<SerializedCanvas>
  const nodes = Array.isArray(objects) ? objects.filter((o) => o && typeof o === 'object') : []
  // 何も書かれないまま保存された文字は、見えないまま残るため取り除く
  return migrateCanvasJson({ objects: nodes }).objects.filter((o) => !isEmptyText(o))
}

// 描く・書き出すのどちらかに失敗する要素が1つでもあると、ボード全体の表示や保存が止まる。
// 壊れた要素だけを除けるよう、1つずつ試しながら作る
const createObject = async (node: SerializedObject): Promise<fabric.Object | null> => {
  try {
    const [obj] = await enliven([node])
    if (!obj) return null
    obj.toObject(CANVAS_SERIALIZE_PROPS)
    obj.render(fabric.util.createCanvasElement().getContext('2d') as CanvasRenderingContext2D)
    return obj
  } catch (e) {
    console.error('Failed to read an element:', e)
    return null
  }
}

// 読み取った内容をボードに広げる。壊れていて除いた要素の数を返す
export const showPage = async (
  canvas: fabric.Canvas,
  nodes: SerializedObject[]
): Promise<number> => {
  const created = await Promise.all(nodes.map(createObject))
  const objects = created.filter((o) => o !== null)
  canvas.clear()
  if (objects.length > 0) canvas.add(...objects)
  return nodes.length - objects.length
}

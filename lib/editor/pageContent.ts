import { fabric } from 'fabric'
import type { SerializedCanvas } from '../canvas/serialize'
import { CANVAS_SERIALIZE_PROPS } from '../canvas/serializeProps'
import { isMergedSticky, migrateCanvasJson } from '../label/legacySticky'
import { fitLabel } from '../label/shapeLabel'
import type { Page } from '../storeHelpers'
import { enliven, type SerializedObject } from './objectGraph'
import { isSafeObject } from './safeObject'

// 応えない外部の画像など、読み終わらない要素を待つのをやめるまで。大きな写真も、内容は手元にあるため
// 数秒で読める。待っている間は保存できないので、長くはしない
const READ_TIMEOUT_MS = 15_000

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
  if (!isSafeObject(node)) return null
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Timed out')), READ_TIMEOUT_MS)
  })
  try {
    const [obj] = await Promise.race([enliven([node]), timeout])
    if (!obj) return null
    obj.toObject(CANVAS_SERIALIZE_PROPS)
    obj.render(fabric.util.createCanvasElement().getContext('2d') as CanvasRenderingContext2D)
    if (isMergedSticky(node)) fitLabel(obj)
    return obj
  } catch (e) {
    console.error('Failed to read an element:', e)
    return null
  } finally {
    clearTimeout(timer)
  }
}

// 以前の版では、いくつか選んで複製したものが、選択の枠ごと1つの要素として残っている。
// 枠を外して、中のものを1つずつにする（複製をくり返していると、枠の中にも枠がある）
const unwrapSelection = (obj: fabric.Object): fabric.Object[] => {
  if (obj.type !== 'activeSelection') return [obj]
  const selection = obj as fabric.ActiveSelection
  const items = [...selection.getObjects()]
  selection.destroy()
  return items.flatMap(unwrapSelection)
}

// 読み取った内容をボードに広げる。壊れていて除いた要素の数を返す
export const showPage = async (
  canvas: fabric.Canvas,
  nodes: SerializedObject[]
): Promise<number> => {
  const created = await Promise.all(nodes.map(createObject))
  const objects = created.filter((o) => o !== null)
  canvas.clear()
  if (objects.length > 0) canvas.add(...objects.flatMap(unwrapSelection))
  return nodes.length - objects.length
}

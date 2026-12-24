import { fabric } from 'fabric'
import type { Layer } from '@/types'
import { internalsOf } from '../canvas/internals'
import { CANVAS_SERIALIZE_PROPS } from '../canvas/serializeProps'
import { remapConnectorEnds } from '../connectors/connectors'
import { getActiveTarget } from '../text/editingOwner'
import { getSceneBox, unionBoxes, boxCenter } from '../geometry/absolute'
import { repairPolygon } from '../geometry/polygon'
import { refitGroupInPlace } from '../geometry/resize'

// fabric の toObject 出力。data 以外は fabric 側に解釈を任せるため unknown で持つ
export interface SerializedObject {
  type: string
  left?: number
  top?: number
  data?: fabric.Object['data']
  objects?: SerializedObject[]
  [key: string]: unknown
}

export interface ClipboardData {
  id: string
  objects: SerializedObject[]
  layers: Layer[]
  center: { x: number; y: number }
}

// fabric の toObject は data を元の要素と共有するため、後の変更が複製側に及ばないよう切り離す
const detachData = (node: SerializedObject): SerializedObject => ({
  ...node,
  ...(node.data && { data: structuredClone(node.data) }),
  ...(node.objects && { objects: node.objects.map(detachData) }),
})

export const serializeObject = (obj: fabric.Object): SerializedObject =>
  detachData(obj.toObject(CANVAS_SERIALIZE_PROPS) as SerializedObject)

// 複数選択の中にあっても、ボード全体の座標で書き出す（選択中の要素は、選択枠からの相対座標を持つため）
export const serializeOnCanvas = (canvas: fabric.Canvas, obj: fabric.Object): SerializedObject =>
  detachData(
    internalsOf(canvas)._toObject(obj, 'toObject', CANVAS_SERIALIZE_PROPS) as SerializedObject
  )

// 選択中の要素を重なり順で返す
export const getSelectedRoots = (canvas: fabric.Canvas): fabric.Object[] => {
  const active = getActiveTarget(canvas)
  if (!active) return []
  const selected = new Set(
    active.type === 'activeSelection' ? (active as fabric.ActiveSelection).getObjects() : [active]
  )
  // グループの中の要素は canvas 直下に無いため対象外
  return canvas.getObjects().filter((o) => selected.has(o))
}

// 選択枠を外して座標を絶対値へ戻してから取り出す（選択中の子は枠からの相対座標になっているため）
export const takeSelectedRoots = (canvas: fabric.Canvas): fabric.Object[] => {
  const roots = getSelectedRoots(canvas)
  if (canvas.getActiveObject()?.type === 'activeSelection') canvas.discardActiveObject()
  return roots
}

export const selectObjects = (canvas: fabric.Canvas, objects: fabric.Object[]): void => {
  const targets = objects.filter((o) => o.selectable !== false && o.visible !== false)
  canvas.discardActiveObject()
  if (targets.length === 1) canvas.setActiveObject(targets[0])
  else if (targets.length > 1) {
    canvas.setActiveObject(new fabric.ActiveSelection(targets, { canvas }))
  }
  canvas.requestRenderAll()
}

// まとめて選んでいる要素の位置や大きさが変わったら、選択の枠も合わせる
export const refitSelection = (canvas: fabric.Canvas): void => {
  const active = canvas.getActiveObject()
  if (active?.type === 'activeSelection') refitGroupInPlace(active)
}

export const getObjectsCenter = (objects: fabric.Object[]): { x: number; y: number } =>
  boxCenter(unionBoxes(objects.map(getSceneBox)))

// 複製時に ID が衝突しないよう、子孫まで含めて振り直す。旧ID→新ID の対応も返す。
// 複製した線は、一緒に複製した相手につなぎ直し、フレームの中の並びも、複製した要素で表す
export const remapIds = (
  objects: SerializedObject[]
): { objects: SerializedObject[]; idMap: Map<string, string> } => {
  const idMap = new Map<string, string>()
  const collect = (node: SerializedObject): void => {
    if (node.data?.id) idMap.set(node.data.id, crypto.randomUUID())
    node.objects?.forEach(collect)
  }
  objects.forEach(collect)

  const visit = (node: SerializedObject, isInsideInstance: boolean): SerializedObject => {
    const { connect, layoutOrder, markOf, ...data } = node.data ?? {}
    // インスタンスの中の線は、要素IDではなく nodeId でつながっているため触らない
    const next = connect && (isInsideInstance ? connect : remapConnectorEnds(connect, idMap))
    // 一緒に複製しなかった要素の上の書き込みは、元の要素に載せたままにする
    const carrierId = markOf && (isInsideInstance ? markOf : (idMap.get(markOf) ?? markOf))
    const isInstance = isInsideInstance || data.type === 'instance'
    return {
      ...node,
      ...(node.data && {
        data: {
          ...data,
          ...(data.id && { id: idMap.get(data.id) }),
          ...(next && { connect: next }),
          ...(carrierId && { markOf: carrierId }),
          ...(layoutOrder && { layoutOrder: layoutOrder.flatMap((id) => idMap.get(id) ?? []) }),
        },
      }),
      ...(node.objects && { objects: node.objects.map((o) => visit(o, isInstance)) }),
    }
  }
  return { objects: objects.map((o) => visit(o, false)), idMap }
}

// 指定オブジェクトに対応するレイヤーと、その子孫レイヤーを集める
export const collectLayers = (layers: Layer[], objectIds: string[]): Layer[] => {
  const ids = new Set(objectIds)
  const picked = new Set<string>()
  const addWithDescendants = (layer: Layer) => {
    if (picked.has(layer.id)) return
    picked.add(layer.id)
    layers.filter((l) => l.parentId === layer.id).forEach(addWithDescendants)
  }
  layers.filter((l) => ids.has(l.objectId)).forEach(addWithDescendants)
  return layers.filter((l) => picked.has(l.id))
}

// 複製したオブジェクトに合わせてレイヤーの木も複製する。複製に含まれない親への参照はそのまま残す
export const cloneLayers = (layers: Layer[], idMap: Map<string, string>): Layer[] => {
  const layerIdMap = new Map(layers.map((l) => [l.id, idMap.get(l.id) ?? crypto.randomUUID()]))
  return layers.map((l) => ({
    ...l,
    id: layerIdMap.get(l.id) as string,
    objectId: idMap.get(l.objectId) ?? crypto.randomUUID(),
    parentId: (l.parentId && layerIdMap.get(l.parentId)) ?? l.parentId,
    ...(l.children && { children: l.children.flatMap((c) => layerIdMap.get(c) ?? []) }),
  }))
}

// 以前の版では、選択の枠ごと複製したものをグループに入れられた。枠のままだと、グループをほどいたときに
// ボードに残り、選択を外すと中のものが別の所へ動くため、ふつうのグループにする
const repairChild = (parent: SerializedObject, node: SerializedObject): SerializedObject => {
  if (parent.type !== 'group' || node.type !== 'activeSelection') return node
  return {
    ...node,
    type: 'group',
    data: { ...node.data, id: node.data?.id ?? crypto.randomUUID() },
  }
}

// 欠けているものを補う。文字ごとの書式が無い文字は、fabric では作れても書き出せない
const repairNode = (node: SerializedObject): SerializedObject => ({
  ...(node.type === 'polygon' ? repairPolygon(node) : node),
  ...(node.type === 'textbox' && !node.styles && { styles: [] }),
  ...(node.objects && { objects: node.objects.map((o) => repairNode(repairChild(node, o))) }),
})

export const enliven = (objects: SerializedObject[]): Promise<fabric.Object[]> =>
  new Promise((resolve) => {
    fabric.util.enlivenObjects(
      objects.map(repairNode),
      (result: fabric.Object[]) => resolve(result),
      'fabric'
    )
  })

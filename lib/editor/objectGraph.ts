import { fabric } from 'fabric'
import type { Layer } from '@/types'
import { CANVAS_SERIALIZE_PROPS, findStickyPartnerOnCanvas } from '../storeHelpers'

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
  objects: SerializedObject[]
  layers: Layer[]
  center: { x: number; y: number }
  pasteCount: number
}

export const serializeObject = (obj: fabric.Object): SerializedObject =>
  obj.toObject(CANVAS_SERIALIZE_PROPS) as SerializedObject

// 選択中の要素を重なり順で返す。付箋は背景と本文の組で扱う
export const getSelectedRoots = (canvas: fabric.Canvas): fabric.Object[] => {
  const active = canvas.getActiveObject()
  if (!active) return []
  const selected =
    active.type === 'activeSelection' ? (active as fabric.ActiveSelection).getObjects() : [active]
  const roots = new Set<fabric.Object>()
  selected.forEach((obj) => {
    roots.add(obj)
    const partner = findStickyPartnerOnCanvas(canvas, obj)
    if (partner) roots.add(partner)
  })
  // レイヤーパネルから選ばれたグループ内の子は canvas 直下に無いため対象外
  return canvas.getObjects().filter((o) => roots.has(o))
}

// 選択枠を外して座標を絶対値へ戻してから取り出す（選択中の子は枠からの相対座標になっているため）
export const takeSelectedRoots = (canvas: fabric.Canvas): fabric.Object[] => {
  const roots = getSelectedRoots(canvas)
  if (canvas.getActiveObject()?.type === 'activeSelection') canvas.discardActiveObject()
  return roots
}

export const selectObjects = (canvas: fabric.Canvas, objects: fabric.Object[]): void => {
  // 付箋の本文は背景に追従するので、単体の付箋は背景だけを選択する
  const isSingleSticky =
    objects.length === 2 &&
    !!objects[0].data?.stickyId &&
    objects[0].data.stickyId === objects[1].data?.stickyId
  const targets = isSingleSticky
    ? objects.filter((o) => o.data?.stickyRole === 'bg')
    : objects.filter((o) => o.selectable !== false)
  canvas.discardActiveObject()
  if (targets.length === 1) canvas.setActiveObject(targets[0])
  else if (targets.length > 1) {
    canvas.setActiveObject(new fabric.ActiveSelection(targets, { canvas }))
  }
  canvas.requestRenderAll()
}

export const getObjectsCenter = (objects: fabric.Object[]): { x: number; y: number } => {
  const boxes = objects.map((o) => o.getBoundingRect(true, true))
  const left = Math.min(...boxes.map((b) => b.left))
  const top = Math.min(...boxes.map((b) => b.top))
  const right = Math.max(...boxes.map((b) => b.left + b.width))
  const bottom = Math.max(...boxes.map((b) => b.top + b.height))
  return { x: (left + right) / 2, y: (top + bottom) / 2 }
}

// 複製時に ID が衝突しないよう、子孫まで含めて振り直す。旧ID→新ID の対応も返す
export const remapIds = (
  objects: SerializedObject[]
): { objects: SerializedObject[]; idMap: Map<string, string> } => {
  const idMap = new Map<string, string>()
  const stickyMap = new Map<string, string>()
  const renew = (map: Map<string, string>, key: string) => {
    const next = map.get(key) ?? crypto.randomUUID()
    map.set(key, next)
    return next
  }
  const visit = (node: SerializedObject): SerializedObject => ({
    ...node,
    ...(node.data && {
      data: {
        ...node.data,
        ...(node.data.id && { id: renew(idMap, node.data.id) }),
        ...(node.data.stickyId && { stickyId: renew(stickyMap, node.data.stickyId) }),
      },
    }),
    ...(node.objects && { objects: node.objects.map(visit) }),
  })
  return { objects: objects.map(visit), idMap }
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

// 複製したオブジェクトに合わせてレイヤーの木も複製する。含まれない親への参照は keepParent で残す
export const cloneLayers = (
  layers: Layer[],
  idMap: Map<string, string>,
  options: { suffix?: string; keepParent?: boolean } = {}
): Layer[] => {
  const layerIdMap = new Map(layers.map((l) => [l.id, idMap.get(l.id) ?? crypto.randomUUID()]))
  return layers.map((l) => {
    const isRoot = !l.parentId || !layerIdMap.has(l.parentId)
    return {
      ...l,
      id: layerIdMap.get(l.id) as string,
      objectId: idMap.get(l.objectId) ?? crypto.randomUUID(),
      name: isRoot && options.suffix ? `${l.name}${options.suffix}` : l.name,
      parentId: isRoot
        ? options.keepParent
          ? l.parentId
          : undefined
        : layerIdMap.get(l.parentId as string),
      ...(l.children && {
        children: l.children.flatMap((c) => layerIdMap.get(c) ?? []),
      }),
    }
  })
}

export const enliven = (objects: SerializedObject[]): Promise<fabric.Object[]> =>
  new Promise((resolve) => {
    fabric.util.enlivenObjects(objects, (result: fabric.Object[]) => resolve(result), 'fabric')
  })

import { fabric } from 'fabric'
import type { SerializedObject } from '../editor/objectGraph'
import { enliven, serializeObject } from '../editor/objectGraph'
import {
  applyResize,
  captureGeometry,
  getOuterSize,
  getParentPlaneBox,
  refitGroupInPlace,
  resizeObjectTo,
  walkObjects,
} from '../geometry/resize'
import { isArrowObject } from '../geometry/linear'
import type {
  ComponentDefinition,
  InstanceOverrides,
  InstancePlacement,
  NodeOverride,
} from './componentTypes'

const THUMBNAIL_SIZE = 192
const TEXT_TYPES = new Set(['i-text', 'text', 'textbox'])
const CENTER_TOLERANCE = 2

export const isTextNode = (node: { type?: string }): boolean => TEXT_TYPES.has(node.type ?? '')

export const isInstance = (obj: fabric.Object | null | undefined): obj is fabric.Group =>
  obj?.data?.type === 'instance'

// 要素の一覧（group 自身は除く）。上書きの編集欄やサムネイル以外の走査に使う
export const flattenNodes = (node: SerializedObject): SerializedObject[] =>
  (node.objects ?? []).flatMap((child) => (child.objects ? flattenNodes(child) : [child]))

// 要素ID等を外し、版をまたいで対応付ける nodeId を付ける。既存の nodeId は保ち、上書きを引き継ぐ
export const normalizeNodes = (
  node: SerializedObject,
  used: Set<string> = new Set()
): SerializedObject => {
  const { id: _id, ...data } = node.data ?? {}
  const nodeId = data.nodeId && !used.has(data.nodeId) ? data.nodeId : crypto.randomUUID()
  used.add(nodeId)
  return {
    ...node,
    data: { ...data, nodeId },
    ...(node.objects && { objects: node.objects.map((child) => normalizeNodes(child, used)) }),
  }
}

// 複数の要素から定義を作る。呼び出し側の要素は変更しない
export const buildDefinition = async (
  objects: SerializedObject[],
  meta: { id: string; name: string; version: number; lockAspect: boolean }
): Promise<ComponentDefinition> => {
  const items = await enliven(objects)
  // 単体のグループは入れ子にせず、その中身をそのままコンポーネントの中身にする
  const only =
    items.length === 1 && items[0].type === 'group' && !isInstance(items[0]) ? items[0] : null
  const group = only ? (only as fabric.Group) : new fabric.Group(items)
  group.set({ angle: 0, flipX: false, flipY: false, opacity: 1 })
  resizeObjectTo(group, {})
  group.setPositionByOrigin(new fabric.Point(0, 0), 'left', 'top')
  const node = normalizeNodes(serializeObject(group))
  const { width, height } = getOuterSize(group)
  return {
    ...meta,
    node: { ...node, data: undefined },
    width,
    height,
    thumbnail: renderThumbnail(group),
  }
}

export const renderThumbnail = (group: fabric.Object): string => {
  const { width, height } = getOuterSize(group)
  const longest = Math.max(width, height, 1)
  return group.toDataURL({ format: 'png', multiplier: THUMBNAIL_SIZE / longest })
}

const findNode = (group: fabric.Object, nodeId: string): fabric.Object | undefined => {
  let found: fabric.Object | undefined
  walkObjects(group, (o) => {
    if (o !== group && o.data?.nodeId === nodeId) found = o
  })
  return found
}

// 文字の差し替えで幅が変わっても、中央揃えのラベルは中央に保つ
const setNodeText = (obj: fabric.IText, text: string, siblings: fabric.Object[]) => {
  const before = getParentPlaneBox(obj)
  const centerX = (before.left + before.right) / 2
  const isCentered = siblings.some((s) => {
    if (s === obj || isTextNode(s)) return false
    const box = getParentPlaneBox(s)
    return (
      box.left <= before.left &&
      box.right >= before.right &&
      Math.abs((box.left + box.right) / 2 - centerX) <= CENTER_TOLERANCE
    )
  })
  obj.set({ text })
  if (isCentered) {
    obj.setPositionByOrigin(new fabric.Point(centerX, obj.getCenterPoint().y), 'center', 'center')
  }
}

const applyNodeOverride = (group: fabric.Object, nodeId: string, override: NodeOverride): void => {
  const target = findNode(group, nodeId)
  if (!target) return
  if (override.text !== undefined && isTextNode(target)) {
    const parent = (target.group ?? group) as fabric.Group
    setNodeText(target as fabric.IText, override.text, parent.getObjects())
  }
  const refs = { ...target.data?.tokenRefs }
  if (override.fill !== undefined) {
    target.set({ fill: override.fill })
    delete refs.fill
    if (isArrowObject(target)) target.set({ stroke: override.fill })
  }
  if (override.stroke !== undefined) {
    target.set({ stroke: override.stroke })
    delete refs.stroke
  }
  // 上書きした色が、トークンの再解決で元に戻らないよう参照を外す
  if (target.data) {
    const hasColor = override.fill !== undefined || override.stroke !== undefined
    // 上書きした色はテーマ切替の自動変換も受けない
    target.data = { ...target.data, tokenRefs: refs, ...(hasColor && { baseTheme: undefined }) }
  }
  target.dirty = true
}

export const applyOverrides = (group: fabric.Object, overrides: InstanceOverrides): void => {
  Object.entries(overrides).forEach(([nodeId, o]) => applyNodeOverride(group, nodeId, o))
  // 文字がはみ出した場合もグループの描画範囲に収める
  refitGroupInPlace(group)
  let parent: fabric.Object | undefined = group
  while (parent) {
    parent.dirty = true
    parent = parent.group
  }
}

// 定義と配置情報から、canvas に置けるインスタンスを組み立てる
export const buildInstance = async (
  definition: ComponentDefinition,
  placement: InstancePlacement
): Promise<fabric.Object> => {
  const [group] = await enliven([definition.node])
  const { left, top, angle, opacity, flipX, flipY, overrides, size, styleScale, lockAspect } =
    placement
  group.set({
    data: {
      id: placement.id,
      type: 'instance',
      componentId: definition.id,
      componentVersion: definition.version,
      lockAspect: lockAspect ?? definition.lockAspect,
      ...(overrides && { overrides }),
      ...(size && { size }),
      ...(styleScale && { styleScale }),
    },
    selectable: true,
    evented: true,
  })
  if (overrides) applyOverrides(group, overrides)
  if (styleScale && styleScale !== 1) {
    applyResize(captureGeometry(group), styleScale, styleScale, 'scale', {
      point: { x: 0, y: 0 },
      originX: 'left',
      originY: 'top',
    })
  }
  if (size) resizeObjectTo(group, size)
  group.set({ angle, opacity, flipX, flipY })
  group.setPositionByOrigin(new fabric.Point(left, top), 'left', 'top')
  group.setCoords()
  return group
}

export const readPlacement = (obj: fabric.Object): InstancePlacement => {
  const topLeft = obj.translateToOriginPoint(obj.getCenterPoint(), 'left', 'top')
  return {
    id: obj.data?.id ?? crypto.randomUUID(),
    left: topLeft.x,
    top: topLeft.y,
    angle: obj.angle ?? 0,
    opacity: obj.opacity ?? 1,
    flipX: !!obj.flipX,
    flipY: !!obj.flipY,
    lockAspect: obj.data?.lockAspect,
    overrides: obj.data?.overrides,
    size: obj.data?.size,
    styleScale: obj.data?.styleScale,
  }
}

const LOCK_PROPS = [
  'visible',
  'selectable',
  'evented',
  'hasControls',
  'lockMovementX',
  'lockMovementY',
  'lockRotation',
  'lockScalingX',
  'lockScalingY',
] as const

// canvas 上の既存インスタンスを、重なり順・配置・表示/ロック状態を保って最新の定義へ差し替える
export const replaceInstance = async (
  canvas: fabric.Canvas,
  current: fabric.Object,
  definition: ComponentDefinition,
  placement: InstancePlacement = readPlacement(current)
): Promise<fabric.Object | null> => {
  const next = await buildInstance(definition, placement)
  const index = canvas.getObjects().indexOf(current)
  // 待っている間に削除・ページ切替された場合は何もしない
  if (index < 0) return null
  LOCK_PROPS.forEach((key) => next.set({ [key]: current[key] }))
  const wasActive = canvas.getActiveObject() === current
  if (wasActive) canvas.discardActiveObject()
  canvas.remove(current)
  canvas.insertAt(next, index, false)
  if (wasActive) canvas.setActiveObject(next)
  return next
}

// 保存時より新しい版が登録されているインスタンスを更新する（ページ読込・Undo の直後にも呼ぶ）
export const syncInstances = async (
  canvas: fabric.Canvas,
  components: ComponentDefinition[]
): Promise<void> => {
  const byId = new Map(components.map((c) => [c.id, c]))
  for (const obj of [...canvas.getObjects()]) {
    if (!isInstance(obj)) continue
    const definition = byId.get(obj.data?.componentId ?? '')
    if (!definition || definition.version === obj.data?.componentVersion) continue
    await replaceInstance(canvas, obj, definition)
  }
  canvas.requestRenderAll()
}

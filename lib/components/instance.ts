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
} from '../geometry/resize'
import { isArrowObject } from '../geometry/linear'
import { refitAncestors } from '../groups/containers'
import { canHaveLabel, markDirty, setLabel } from '../label/shapeLabel'
import { fitTextWidth } from '../text/textObject'
import { isTextObject } from '../text/textTypes'
import type {
  ComponentContent,
  ComponentDefinition,
  InstanceOverrides,
  InstancePlacement,
  NodeOverride,
} from './componentTypes'
import { findNode, isInstance, normalizeNodes } from './nodePaths'

const THUMBNAIL_SIZE = 192
const CENTER_TOLERANCE = 2

export const renderThumbnail = (group: fabric.Object): string => {
  const { width, height } = getOuterSize(group)
  const longest = Math.max(width, height, 1)
  return group.toDataURL({ format: 'png', multiplier: THUMBNAIL_SIZE / longest })
}

// グループの現在の状態を、部品の中身として書き出す
export const describeGroup = (group: fabric.Group): ComponentContent => {
  group.set({ angle: 0, flipX: false, flipY: false, opacity: 1 })
  resizeObjectTo(group, {})
  group.setPositionByOrigin(new fabric.Point(0, 0), 'left', 'top')
  const { width, height } = getOuterSize(group)
  return {
    node: { ...normalizeNodes(serializeObject(group)), data: undefined },
    width,
    height,
    thumbnail: renderThumbnail(group),
  }
}

// 複数の要素から部品の中身を作る。呼び出し側の要素は変更しない
export const buildContent = async (objects: SerializedObject[]): Promise<ComponentContent> => {
  const items = await enliven(objects)
  // 単体のグループは入れ子にせず、その中身をそのままコンポーネントの中身にする
  const only =
    items.length === 1 && items[0].type === 'group' && !isInstance(items[0]) ? items[0] : null
  return describeGroup((only ?? new fabric.Group(items)) as fabric.Group)
}

// 文字の差し替えや太字で幅が変わっても、中央揃えのラベルは中央に保つ
const setNodeText = (
  obj: fabric.IText,
  { text, bold }: NodeOverride,
  siblings: fabric.Object[]
): void => {
  const before = getParentPlaneBox(obj)
  const centerX = (before.left + before.right) / 2
  const isCentered = siblings.some((s) => {
    if (s === obj || isTextObject(s)) return false
    const box = getParentPlaneBox(s)
    return (
      box.left <= before.left &&
      box.right >= before.right &&
      Math.abs((box.left + box.right) / 2 - centerX) <= CENTER_TOLERANCE
    )
  })
  obj.set({
    ...(text !== undefined && { text }),
    ...(bold !== undefined && { fontWeight: bold ? 'bold' : 'normal' }),
  })
  fitTextWidth(obj)
  if (isCentered) {
    obj.setPositionByOrigin(new fabric.Point(centerX, obj.getCenterPoint().y), 'center', 'center')
  }
}

const applyNodeOverride = (group: fabric.Object, key: string, override: NodeOverride): void => {
  const target = findNode(group, key)
  if (!target) return
  const { text, bold, fill, stroke } = override
  const parent = (target.group ?? group) as fabric.Group
  const isTextChanged = text !== undefined || bold !== undefined
  if (isTextChanged) {
    if (isTextObject(target)) setNodeText(target, override, parent.getObjects())
    else if (canHaveLabel(target)) {
      setLabel(target, {
        ...(text !== undefined && { text }),
        ...(bold !== undefined && { bold }),
      })
    }
  }
  const refs = { ...target.data?.tokenRefs }
  if (fill !== undefined) {
    target.set({ fill })
    delete refs.fill
    if (isArrowObject(target)) target.set({ stroke: fill })
  }
  if (stroke !== undefined) {
    target.set({ stroke })
    delete refs.stroke
  }
  // 上書きした色が、トークンの再解決で元に戻らないよう参照を外す
  if (target.data) {
    const hasColor = fill !== undefined || stroke !== undefined
    // 上書きした色はテーマ切替の自動変換も受けない
    target.data = { ...target.data, tokenRefs: refs, ...(hasColor && { baseTheme: undefined }) }
  }
  markDirty(target)
  // 文字がはみ出した場合も、外側のグループの描画範囲に収める
  if (isTextChanged) refitAncestors(parent)
}

const applyOverrides = (group: fabric.Object, overrides: InstanceOverrides): void =>
  Object.entries(overrides).forEach(([key, o]) => applyNodeOverride(group, key, o))

// 部品の中の要素を、置いた先でだけ変える。前の変更は、同じ項目だけを置き換える
export const overrideNodes = (instance: fabric.Object, patches: InstanceOverrides): void => {
  const overrides = { ...instance.data?.overrides }
  Object.entries(patches).forEach(([key, patch]) => {
    overrides[key] = { ...overrides[key], ...patch }
  })
  instance.data = { ...instance.data, overrides }
  applyOverrides(instance, patches)
}

// 表示する見た目を選ぶ。バリアントが消えていたら、最初の見た目に戻す
export const resolveVariant = (
  definition: ComponentDefinition,
  variantId: string | undefined
): ComponentContent & { id: string } =>
  definition.variants?.find((v) => v.id === variantId) ?? definition

// 定義と配置情報から、canvas に置けるインスタンスを組み立てる
export const buildInstance = async (
  definition: ComponentDefinition,
  placement: InstancePlacement
): Promise<fabric.Object> => {
  const content = resolveVariant(definition, placement.variantId)
  const [group] = await enliven([content.node])
  const { left, top, angle, opacity, flipX, flipY, overrides, size, styleScale, lockAspect } =
    placement
  group.set({
    data: {
      id: placement.id,
      type: 'instance',
      componentId: definition.id,
      componentVersion: definition.version,
      lockAspect: lockAspect ?? definition.lockAspect,
      ...(content !== definition && { variantId: content.id }),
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
    variantId: obj.data?.variantId,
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

const copyLockState = (from: fabric.Object, to: fabric.Object): void =>
  LOCK_PROPS.forEach((key) => to.set({ [key]: from[key] }))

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
  copyLockState(current, next)
  const wasActive = canvas.getActiveObject() === current
  if (wasActive) canvas.discardActiveObject()
  canvas.remove(current)
  canvas.insertAt(next, index, false)
  if (wasActive) canvas.setActiveObject(next)
  return next
}

type DefinitionIndex = Map<string, ComponentDefinition>

export const indexDefinitions = (components: ComponentDefinition[]): DefinitionIndex =>
  new Map(components.map((c) => [c.id, c]))

const outdatedDefinition = (
  obj: fabric.Object,
  index: DefinitionIndex
): ComponentDefinition | null => {
  const definition = index.get(obj.data?.componentId ?? '')
  return definition && definition.version !== obj.data?.componentVersion ? definition : null
}

// グループの中にある古い版のインスタンスを作り直す。作り直したものがあれば true
export const refreshInGroup = async (
  group: fabric.Group,
  index: DefinitionIndex
): Promise<boolean> => {
  let isChanged = false
  for (const child of [...group.getObjects()]) {
    if (child.type !== 'group') continue
    if (!isInstance(child)) {
      if (await refreshInGroup(child as fabric.Group, index)) isChanged = true
      continue
    }
    const definition = outdatedDefinition(child, index)
    if (!definition) continue
    const next = await buildInstance(definition, readPlacement(child))
    const siblings = (group as unknown as { _objects: fabric.Object[] })._objects
    const at = siblings.indexOf(child)
    if (at < 0) continue
    copyLockState(child, next)
    const { nodeId } = child.data ?? {}
    next.data = { ...next.data, ...(nodeId && { nodeId }) }
    if (!child.data?.id) delete next.data.id
    delete child.group
    next.group = group
    siblings[at] = next
    isChanged = true
  }
  if (isChanged) {
    refitGroupInPlace(group)
    markDirty(group)
  }
  return isChanged
}

// 保存時より新しい版が登録されているインスタンスを更新する（ページ読込・Undo の直後にも呼ぶ）
export const syncInstances = async (
  canvas: fabric.Canvas,
  components: ComponentDefinition[]
): Promise<void> => {
  const index = indexDefinitions(components)
  for (const obj of [...canvas.getObjects()]) {
    if (obj.type !== 'group') continue
    if (!isInstance(obj)) {
      if (await refreshInGroup(obj as fabric.Group, index)) obj.setCoords()
      continue
    }
    const definition = outdatedDefinition(obj, index)
    if (definition) await replaceInstance(canvas, obj, definition)
  }
  canvas.requestRenderAll()
}

import { fabric } from 'fabric'
import { rememberChosen, type ColorKey, type ColorTone } from '../editor/chosenColor'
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
import { isLinearObject } from '../geometry/linear'
import { refitAncestors } from '../groups/containers'
import { canHaveLabel, markDirty, setLabel } from '../label/shapeLabel'
import { fitTextWidth } from '../text/textObject'
import { isTextObject } from '../text/textTypes'
import { dropTokenRefs } from '../tokens/refKeys'
import type {
  ComponentContent,
  ComponentDefinition,
  InstanceOverrides,
  InstancePlacement,
  NodeOverride,
} from './componentTypes'
import { mergeOverride } from './instanceChanges'
import { hasLayout, layoutGroup, layoutPlaced } from './instanceLayout'
import { foldLegacyKeys } from './legacyOverrides'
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

// 上書きした色は、トークンの値では変えない。明暗では、選んだときの明るさが分かるものだけを変える
const paintNode = (target: fabric.Object, override: NodeOverride): void => {
  const { fill, stroke, textFill, fillTone, strokeTone, textFillTone } = override
  const paint = (key: ColorKey, color: string | undefined, tone: ColorTone = 'both') => {
    if (color === undefined) return
    target.set({ [key]: color })
    dropTokenRefs(target, key)
    rememberChosen(target, key, color, tone)
  }
  if (isLinearObject(target)) {
    // 線と矢印は、軸と矢じりを同じ色に保つ
    const color = stroke ?? fill
    const tone = stroke === undefined ? fillTone : strokeTone
    paint('fill', color, tone)
    paint('stroke', color, tone)
  } else {
    paint('fill', fill, fillTone)
    paint('stroke', stroke, strokeTone)
  }
  const label = target.data?.label
  if (textFill === undefined || !label) return
  target.data = {
    ...target.data,
    label: { ...label, fill: textFill, baseFill: textFill, baseTheme: textFillTone },
  }
  dropTokenRefs(target, 'textFill')
}

const applyNodeOverride = (group: fabric.Object, key: string, override: NodeOverride): void => {
  const target = findNode(group, key)
  if (!target) return
  const parent = (target.group ?? group) as fabric.Group
  const { text, bold } = override
  const isTextChanged = changesText(override)
  if (isTextChanged) {
    if (isTextObject(target)) setNodeText(target, override, parent.getObjects())
    else if (canHaveLabel(target)) {
      setLabel(target, {
        ...(text !== undefined && { text }),
        ...(bold !== undefined && { bold }),
      })
    }
  }
  paintNode(target, override)
  markDirty(target)
  // 文字がはみ出した場合も、外側のグループの描画範囲に収める
  if (isTextChanged) refitAncestors(parent)
}

const applyOverrides = (group: fabric.Object, overrides: InstanceOverrides): void =>
  Object.entries(overrides).forEach(([key, o]) => applyNodeOverride(group, key, o))

// 文字の幅が変わる変更か
export const changesText = ({ text, bold }: NodeOverride): boolean =>
  text !== undefined || bold !== undefined

// 部品の中の要素を、置いた先でだけ変える。前の変更は、同じ項目だけを置き換える
export const overrideNodes = (instance: fabric.Object, patches: InstanceOverrides): void => {
  const overrides = Object.entries(patches).reduce<InstanceOverrides | undefined>(
    (merged, [key, patch]) => mergeOverride(merged, key, patch),
    instance.data?.overrides
  )
  instance.data = { ...instance.data, overrides }
  applyOverrides(instance, patches)
  // 文字の幅が変わったら、中身を並べ直す。大きさを決めて置いたものは、作り直して合わせる（relayoutInstances）
  if (!instance.data.size && Object.values(patches).some(changesText)) layoutPlaced(instance)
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
  const { left, top, angle, opacity, flipX, flipY, size, styleScale, lockAspect, markOf } =
    placement
  const overrides = placement.overrides && foldLegacyKeys(group, placement.overrides)
  group.set({
    data: {
      id: placement.id,
      type: 'instance',
      componentId: definition.id,
      componentVersion: definition.version,
      // 固定していない部品は、中の画像などに合わせて決める
      lockAspect: lockAspect ?? (definition.lockAspect || undefined),
      ...(content !== definition && { variantId: content.id }),
      ...(overrides && { overrides }),
      ...(size && { size }),
      ...(styleScale && { styleScale }),
      ...(markOf && { markOf }),
    },
    selectable: true,
    evented: true,
  })
  // 文字で高さが伸びた中身を広げると、まわりとの間隔が崩れるため、大きさを決めたものは先に合わせる。
  // 中を自動で並べるものは、並べ終えてからでないと大きさを合わせられない
  const isSizedFirst = !!size && !hasLayout(group)
  if (overrides && !isSizedFirst) applyOverrides(group, overrides)
  if (styleScale && styleScale !== 1) {
    applyResize(captureGeometry(group), styleScale, styleScale, 'scale', {
      point: { x: 0, y: 0 },
      originX: 'left',
      originY: 'top',
    })
  }
  layoutGroup(group, styleScale)
  if (size) resizeObjectTo(group, size)
  if (overrides && isSizedFirst) applyOverrides(group, overrides)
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
    markOf: obj.data?.markOf,
  }
}

interface GroupInternals {
  _objects: fabric.Object[]
  _set: (key: string, value: unknown) => void
}

// 組み直した中身を、いまのインスタンスに移す
const takeContent = (instance: fabric.Object, next: fabric.Object): void => {
  const { x, y } = instance.translateToOriginPoint(instance.getCenterPoint(), 'left', 'top')
  const { id, nodeId, name, markOf } = instance.data ?? {}
  const { id: _id, ...data } = next.data ?? {}
  const internals = instance as unknown as GroupInternals
  internals._objects = (next as fabric.Group).getObjects()
  internals._objects.forEach((child) => {
    child.group = instance as fabric.Group
  })
  internals._set('canvas', instance.canvas)
  instance.data = {
    ...data,
    ...(id && { id }),
    ...(nodeId && { nodeId }),
    ...(name && { name }),
    ...(markOf && { markOf }),
  }
  const { width, height, scaleX, scaleY } = next
  instance.set({ width, height, scaleX, scaleY })
  instance.setPositionByOrigin(new fabric.Point(x, y), 'left', 'top')
  instance.setCoords()
  markDirty(instance)
}

// 置いてあるインスタンスを、最新の定義で組み直す。中身だけを入れ替えて要素そのものは替えないため、
// 位置・重なり順・選択・ロックと、開いているグループの内か外かが、そのまま残る
export const rebuildInstance = async (
  instance: fabric.Object,
  definition: ComponentDefinition,
  changes: Partial<InstancePlacement> = {}
): Promise<void> => {
  const { data } = instance
  const next = await buildInstance(definition, { ...readPlacement(instance), ...changes })
  if (instance.data === data) {
    takeContent(instance, next)
    return
  }
  // 画像の読み込みを待つ間に別の所が変わったら、それも残るように、変わった後のものから組み直す。
  // 切り離されたものと、もっと新しい定義で組み直されたものには触らない
  const { componentId, componentVersion = 0 } = instance.data ?? {}
  if (componentId === definition.id && componentVersion <= definition.version) {
    await rebuildInstance(instance, definition, changes)
  }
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
  for (const child of group.getObjects()) {
    if (child.type !== 'group') continue
    if (!isInstance(child)) {
      if (await refreshInGroup(child as fabric.Group, index)) isChanged = true
      continue
    }
    const definition = outdatedDefinition(child, index)
    if (!definition) continue
    await rebuildInstance(child, definition)
    isChanged = true
  }
  if (isChanged) {
    refitGroupInPlace(group)
    markDirty(group)
  }
  return isChanged
}

// 古い版のインスタンスを、登録されている最新の版に合わせる（まだボードに置いていないものでもよい）
export const refreshInstances = async (
  objects: fabric.Object[],
  components: ComponentDefinition[]
): Promise<void> => {
  const index = indexDefinitions(components)
  for (const obj of objects) {
    if (obj.type !== 'group') continue
    if (!isInstance(obj)) {
      if (await refreshInGroup(obj as fabric.Group, index)) obj.setCoords()
      continue
    }
    const definition = outdatedDefinition(obj, index)
    if (definition) await rebuildInstance(obj, definition)
  }
}

// 保存時より新しい版が登録されているインスタンスを更新する（ページ読込・Undo の直後にも呼ぶ）
export const syncInstances = async (
  canvas: fabric.Canvas,
  components: ComponentDefinition[]
): Promise<void> => {
  await refreshInstances(canvas.getObjects(), components)
  canvas.requestRenderAll()
}

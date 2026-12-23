import type { fabric } from 'fabric'
import type { ObjectProperties, SelectionKind } from '../store'
import { getObjectSize, walkObjects } from '../geometry/resize'
import { boxOfPoints } from '../geometry/absolute'
import { getLinearPoints, isArrowObject, isElbow, isLinearObject } from '../geometry/linear'
import { hasLabelText, isSticky, resolveLabelFill } from '../label/shapeLabel'
import { readTextStyle } from '../text/textStyle'
import { isTextObject } from '../text/textTypes'
import { isFrame } from '../frames/frames'
import { BINDABLE_PROPS } from '../tokens/tokenConstants'

// 複数の要素を選んでいるときの選択ID
export const MULTI_SELECTION_ID = '__multi_selection__'

// 画像とペンの線は、ゆがむと別のものに見えるため、既定で縦横比を保つ
const ASPECT_LOCKED_TYPES = new Set(['image', 'path'])

// fabric の fill/stroke は Pattern/Gradient も取りうるが、本アプリは文字列カラーのみ扱う
const asColorString = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined)

// 縦横比を保って大きさを変えるか。固定していないグループや複数の選択は、中の要素に合わせる
export const isAspectLocked = (obj: fabric.Object): boolean => {
  const { lockAspect } = obj.data ?? {}
  if (lockAspect !== undefined) return lockAspect
  if (obj.type === 'group' || obj.type === 'activeSelection') {
    return (obj as fabric.Group).getObjects().some(isAspectLocked)
  }
  return ASPECT_LOCKED_TYPES.has(obj.type ?? '') && !isLinearObject(obj)
}

export const kindOfObject = (obj: fabric.Object): SelectionKind => {
  if (obj.data?.type === 'instance') return 'instance'
  if (obj.type === 'group') return 'group'
  if (isFrame(obj)) return 'frame'
  if (isSticky(obj)) return 'sticky'
  if (isLinearObject(obj)) return 'linear'
  if (isTextObject(obj)) return 'text'
  if (obj.type === 'image') return 'image'
  if (obj.type === 'path') return 'pen'
  return 'shape'
}

const isVisibleColor = (v: unknown): v is string =>
  typeof v === 'string' && v !== '' && v !== 'transparent'

// 要素が実際に描いている色のプロパティ（太さ 0 の線などは含めない）
export const getPaintedColorKeys = (obj: fabric.Object): ('fill' | 'stroke')[] => {
  const keys: ('fill' | 'stroke')[] = []
  if (obj.type !== 'line' && isVisibleColor(obj.fill)) keys.push('fill')
  if ((obj.strokeWidth ?? 0) > 0 && isVisibleColor(obj.stroke)) keys.push('stroke')
  return keys
}

const readGroupColors = (group: fabric.Object): string[] => {
  const colors = new Set<string>()
  walkObjects(group, (o) => {
    if (o.type === 'group') return
    getPaintedColorKeys(o).forEach((key) => colors.add(o[key] as string))
    if (hasLabelText(o) && o.data.label.fill) colors.add(resolveLabelFill(o))
  })
  return [...colors]
}

// 画面に表示する X/Y。グループ内なら親の左上から、線/矢印なら通り道の左上から測る
// （fabric の left/top は、グループ内では親の中心、矢印では自身の中心が基準になっている）
export const getDisplayPosition = (obj: fabric.Object): { left: number; top: number } => {
  let { left = 0, top = 0 } = obj
  if (isLinearObject(obj)) {
    ;({ left, top } = boxOfPoints(getLinearPoints(obj)))
  }
  const { group } = obj
  if (group?.type !== 'group') return { left, top }
  return { left: left + (group.width ?? 0) / 2, top: top + (group.height ?? 0) / 2 }
}

// 塗り・線・文字の値。種類ごとに、意味のあるものだけを返す
const readStyle = (obj: fabric.Object, kind: SelectionKind): ObjectProperties => {
  const isContainer = kind === 'group' || kind === 'instance'
  if (isContainer) return kind === 'group' ? { groupColors: readGroupColors(obj) } : {}
  const { tokenRefs } = obj.data ?? {}
  if (kind === 'text') {
    // 文字の色は、図形の中の文字と同じ「文字色」として扱う
    const { fill, ...refs } = tokenRefs ?? {}
    return { ...readTextStyle(obj), tokenRefs: tokenRefs && { ...refs, textFill: fill } }
  }
  if (kind === 'image') return {}
  const hasStroke = kind !== 'sticky'
  return {
    fill: kind === 'linear' || kind === 'pen' ? undefined : asColorString(obj.fill),
    stroke: hasStroke ? asColorString(obj.stroke) : undefined,
    strokeWidth: hasStroke ? obj.strokeWidth : undefined,
    isDashed: hasStroke ? !!obj.data?.isDashed : undefined,
    cornerRadius:
      obj.type === 'rect' && kind !== 'sticky' ? ((obj as fabric.Rect).rx ?? 0) : undefined,
    ...(kind !== 'frame' && readTextStyle(obj)),
    ...(kind === 'linear' && { heads: obj.type === 'line' ? 'none' : (obj.data?.heads ?? 'end') }),
    ...(isArrowObject(obj) && { lineShape: isElbow(obj) ? 'elbow' : 'straight' }),
    ...(kind === 'frame' && { layout: obj.data?.layout ?? null }),
    tokenRefs,
  }
}

// 位置と大きさ。複数の選択なら、選んだ範囲全体のもの
const readGeometry = (obj: fabric.Object): ObjectProperties => ({
  ...getDisplayPosition(obj),
  ...getObjectSize(obj),
  lockAspect: isAspectLocked(obj),
})

// 選択中オブジェクトから、プロパティパネルが表示する値を読み取る
export const readObjectProps = (obj: fabric.Object): ObjectProperties => {
  const kind = kindOfObject(obj)
  const style = readStyle(obj, kind)
  const geometry = readGeometry(obj)
  return {
    kind,
    ...style,
    hasText: kind === 'text' || kind === 'sticky' || !!style.text,
    ...geometry,
    // かぎ形の線は、折れ方が決まっていて、長さや向きを数値では決められない
    width: isElbow(obj) ? undefined : geometry.width,
    height: kind === 'linear' ? undefined : geometry.height,
    angle: isElbow(obj) ? undefined : obj.angle,
    opacity: obj.opacity,
    isArrow: obj.data?.type === 'arrow',
    isLinear: kind === 'linear',
    componentId: kind === 'instance' ? obj.data?.componentId : undefined,
    variantId: kind === 'instance' ? obj.data?.variantId : undefined,
  }
}

// 複数選択なら中の要素を、そうでなければその要素だけを返す
export const selectedObjectsOf = (active: fabric.Object): fabric.Object[] =>
  active.type === 'activeSelection' ? (active as fabric.ActiveSelection).getObjects() : [active]

const SHARED_KEYS = [
  'fill',
  'stroke',
  'strokeWidth',
  'isDashed',
  'cornerRadius',
  'fontSize',
  'textFill',
  'textAlign',
  'bold',
  'heads',
  'lineShape',
  'opacity',
] as const

const TEXT_KEYS = new Set<string>(['fontSize', 'textFill', 'textAlign', 'bold'])

// その項目を持つ要素が、すべて同じトークンを使っているものだけを返す
const readSharedRefs = (all: ObjectProperties[]): ObjectProperties['tokenRefs'] =>
  Object.fromEntries(
    BINDABLE_PROPS.flatMap((key) => {
      const [ref, ...rest] = new Set(
        all.filter((p) => p[key] !== undefined).map((p) => p.tokenRefs?.[key])
      )
      return ref && rest.length === 0 ? [[key, ref]] : []
    })
  )

// すべて同じ部品なら、1つのときと同じ操作ができるよう、その部品として扱う
const readSharedComponent = ([first, ...rest]: ObjectProperties[]): ObjectProperties => {
  const isSame = !!first?.componentId && rest.every((p) => p.componentId === first.componentId)
  if (!isSame) return {}
  const { componentId, variantId } = first
  const isMixed = rest.some((p) => p.variantId !== variantId)
  return { componentId, ...(isMixed ? { mixed: ['variantId'] } : { variantId }) }
}

// 複数選択のときの値。要素ごとに違うものは mixed に入れ、値は先頭の要素のものを返す
export const readSharedProps = (objects: fabric.Object[]): ObjectProperties => {
  const all = objects.map(readObjectProps)
  const kinds = new Set(all.map((p) => p.kind))
  const result: Record<string, unknown> = {
    kind: kinds.size === 1 ? all[0]?.kind : 'mixed',
    count: objects.length,
    hasText: all.some((p) => p.hasText),
  }
  const component = readSharedComponent(all)
  const mixed: string[] = [...(component.mixed ?? [])]
  const withText = all.filter((p) => p.hasText)
  SHARED_KEYS.forEach((key) => {
    // まだ文字の無い図形の書式は見えないため、文字のあるものがそろっていれば、そろっているとみなす
    const holders = TEXT_KEYS.has(key) && withText.length > 0 ? withText : all
    const values = holders.map((p) => p[key]).filter((v) => v !== undefined)
    if (values.length === 0) return
    result[key] = values[0]
    if (values.some((v) => v !== values[0])) mixed.push(key)
  })
  return { ...component, ...result, mixed, tokenRefs: readSharedRefs(all) } as ObjectProperties
}

// 選択全体の値。単体・複数のどちらでも、画面にそのまま出せる形で返す
export const readSelectionProps = (active: fabric.Object): ObjectProperties =>
  active.type === 'activeSelection'
    ? { ...readSharedProps(selectedObjectsOf(active)), ...readGeometry(active) }
    : readObjectProps(active)

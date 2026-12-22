import type { fabric } from 'fabric'
import type { ObjectProperties } from '../store'
import { getObjectSize, walkObjects } from '../geometry/resize'
import { getLinearEndpoints, isLinearObject } from '../geometry/linear'

const TEXT_TYPES = new Set(['i-text', 'text', 'textbox'])
// 画像とフリーハンドは、既定で縦横比を保つ
const ASPECT_LOCKED_TYPES = new Set(['image', 'path'])

// fabric の fill/stroke は Pattern/Gradient も取りうるが、本アプリは文字列カラーのみ扱う
const asColorString = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined)

export const isAspectLocked = (obj: fabric.Object): boolean =>
  obj.data?.lockAspect ?? (ASPECT_LOCKED_TYPES.has(obj.type ?? '') && !isLinearObject(obj))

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
    if (o.type !== 'group') getPaintedColorKeys(o).forEach((key) => colors.add(o[key] as string))
  })
  return [...colors]
}

// 画面に表示する X/Y。グループ内なら親の左上から、線/矢印なら端点の左上から測る
// （fabric の left/top は、グループ内では親の中心、矢印では自身の中心が基準になっている）
export const getDisplayPosition = (obj: fabric.Object): { left: number; top: number } => {
  let { left = 0, top = 0 } = obj
  if (isLinearObject(obj)) {
    const [a, b] = getLinearEndpoints(obj)
    left = Math.min(a.x, b.x)
    top = Math.min(a.y, b.y)
  }
  const { group } = obj
  if (group?.type !== 'group') return { left, top }
  return { left: left + (group.width ?? 0) / 2, top: top + (group.height ?? 0) / 2 }
}

// 選択中オブジェクトから、プロパティパネルが表示する値を読み取る
export const readObjectProps = (obj: fabric.Object): ObjectProperties => {
  const isInstance = obj.data?.type === 'instance'
  const isGroup = obj.type === 'group'
  const isLinear = isLinearObject(obj)
  const size = getObjectSize(obj)
  return {
    fill: isGroup || obj.type === 'line' ? undefined : asColorString(obj.fill),
    stroke: isGroup ? undefined : asColorString(obj.stroke),
    strokeWidth: isGroup ? undefined : obj.strokeWidth,
    fontSize: TEXT_TYPES.has(obj.type ?? '') ? (obj as fabric.IText).fontSize : undefined,
    cornerRadius: obj.type === 'rect' ? ((obj as fabric.Rect).rx ?? 0) : undefined,
    groupColors: isGroup && !isInstance ? readGroupColors(obj) : undefined,
    ...getDisplayPosition(obj),
    width: size.width,
    height: isLinear ? undefined : size.height,
    angle: obj.angle,
    opacity: obj.opacity,
    lockAspect: isAspectLocked(obj),
    isArrow: obj.data?.type === 'arrow',
    isLinear,
    componentId: isInstance ? obj.data?.componentId : undefined,
    tokenRefs: obj.data?.tokenRefs,
  }
}

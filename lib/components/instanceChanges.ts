import type { fabric } from 'fabric'
import { getObjectSize } from '../geometry/resize'
import type { Theme } from '../editor/palette'
import type {
  InstanceOverrides,
  InstanceSize,
  NodeOverride,
  OverrideColorKey,
} from './componentTypes'
import { isInstance } from './nodePaths'

const hasValue = (override: NodeOverride): boolean =>
  Object.values(override).some((value) => value !== undefined)

const COLOR_KEYS: OverrideColorKey[] = ['fill', 'stroke', 'textFill']

// 変えた色に、選んだときの明るさを添える。色を元の部品に戻すときは、明るさも消す
export const withColorTones = (patch: NodeOverride, tone: Theme): NodeOverride => ({
  ...patch,
  ...Object.fromEntries(
    COLOR_KEYS.filter((key) => key in patch).map((key) => [
      `${key}Tone`,
      patch[key] === undefined ? undefined : tone,
    ])
  ),
})

// 上書きを1つ加える。値を消して何も残らなくなった要素は、変えていないものとして取り除く
export const mergeOverride = (
  overrides: InstanceOverrides = {},
  nodeKey: string,
  patch: NodeOverride
): InstanceOverrides | undefined => {
  const merged = { ...overrides, [nodeKey]: { ...overrides[nodeKey], ...patch } }
  const entries = Object.entries(merged).filter(([, override]) => hasValue(override))
  return entries.length > 0 ? Object.fromEntries(entries) : undefined
}

// 置いた先で、元の部品から変えた所があるか（文字・色・大きさ）
export const hasInstanceChanges = ({ data }: fabric.Object): boolean =>
  !!data?.size ||
  (data?.styleScale ?? 1) !== 1 ||
  Object.values(data?.overrides ?? {}).some(hasValue)

type SizeAxis = keyof InstanceSize
const BOTH_AXES: SizeAxis[] = ['width', 'height']

// 傾いた子にとっての向き。90度なら縦と横が入れ替わり、斜めなら両方が変わる
const axesWithin = (child: fabric.Object, axes: SizeAxis[]): SizeAxis[] => {
  const turn = Math.abs((child.angle ?? 0) % 180)
  if (turn === 0) return axes
  return turn === 90 ? axes.map((axis) => (axis === 'width' ? 'height' : 'width')) : BOTH_AXES
}

// 手で変えた大きさを記録し、元の部品を直した後も保つ。axes は変えた向きで、ほかの向きは元の部品に合わせる。
// グループや複数の選択では、中にあるインスタンスのそれぞれに記録する
export const recordInstanceResize = (
  obj: fabric.Object,
  scaleFactor?: number,
  axes: SizeAxis[] = BOTH_AXES
): void => {
  if (!isInstance(obj)) {
    if (obj.type === 'group' || obj.type === 'activeSelection') {
      recordResizeWithin(obj, scaleFactor, axes)
    }
    return
  }
  const { size, styleScale = 1, ...data } = obj.data ?? {}
  // 線や文字も一緒に拡大したときは倍率で残し、手で決めていた向きの大きさだけを合わせ直す
  const isScaled = scaleFactor !== undefined
  const kept = isScaled ? BOTH_AXES.filter((axis) => size?.[axis] !== undefined) : axes
  const current = getObjectSize(obj)
  const next = { ...size, ...Object.fromEntries(kept.map((axis) => [axis, current[axis]])) }
  obj.data = {
    ...data,
    ...(Object.keys(next).length > 0 && { size: next }),
    ...((isScaled || styleScale !== 1) && { styleScale: styleScale * (scaleFactor ?? 1) }),
  }
}

// グループの中身のそれぞれに記録する。インスタンスに使うと、その中の部品に記録する
export const recordResizeWithin = (
  group: fabric.Object,
  scaleFactor?: number,
  axes: SizeAxis[] = BOTH_AXES
): void =>
  (group as fabric.Group)
    .getObjects()
    .forEach((child) => recordInstanceResize(child, scaleFactor, axesWithin(child, axes)))

import type { fabric } from 'fabric'
import type { TokensData, ModeId, TokenValue } from './tokenTypes'
import {
  BINDABLE_PROPS,
  PROP_ALLOWED_TYPES,
  TOKEN_USAGES,
  type BindableProp,
} from './tokenConstants'
import { toNumber } from './tokenValues'
import { rememberChosen, type ColorKey } from '../editor/chosenColor'
import { holdsProperty } from '../editor/objectProps'
import type { Theme } from '../editor/palette'
import { isLinearObject } from '../geometry/linear'
import { arrangeFrames } from '../components/instanceLayout'
import { isInstance } from '../components/nodePaths'
import { getOuterSize, refitGroup, refitGroupInPlace, setStrokeWidth } from '../geometry/resize'
import { canHaveLabel, setLabel } from '../label/shapeLabel'
import { fitTextWidth } from '../text/textObject'
import { isTextObject } from '../text/textTypes'

// 計算の誤差では、大きさが変わったとみなさない
const SIZE_EPSILON = 0.01

// トークンIDから指定モードの値を解決する。
// モードに値が無ければ、トークンが属するコレクションの先頭モード → values の最初、の順でフォールバック。
// 見つからなければ undefined（削除済み/欠番トークン = orphan）。
export function resolveToken(
  data: TokensData,
  tokenId: string,
  mode: ModeId
): TokenValue | undefined {
  const token = data.tokens.find((t) => t.id === tokenId)
  if (!token) return undefined
  if (mode in token.values) return token.values[mode]
  const collection = data.collections.find((c) => c.id === token.collectionId)
  const fallbackMode = collection?.modeIds.find((m) => m in token.values)
  if (fallbackMode) return token.values[fallbackMode]
  const firstKey = Object.keys(token.values)[0]
  return firstKey !== undefined ? token.values[firstKey] : undefined
}

// プロパティ別に fabric が受け取れる primitive へ整形する。
// 色は文字列、大きさ(strokeWidth/fontSize など)は数値にする。読み込んだファイルの負の値や、
// けた違いの値で要素が見えなくならないよう、その項目が取れる範囲に収める
export function coerceForProp(raw: TokenValue, prop: BindableProp): string | number {
  const usage = TOKEN_USAGES.find(({ props }) => props.includes(prop))
  if (usage?.type === 'color') return String(raw)
  const { min = 0, max = Infinity } = usage ?? {}
  return Math.min(max, Math.max(min, toNumber(raw)))
}

// fabric の set 型は fontSize を keyof Object に持たないため、動的キー設定はゆるい型でラップする
const setFabricProp = (obj: fabric.Object, key: string, value: unknown) => {
  ;(obj as unknown as { set: (k: string, v: unknown) => void }).set(key, value)
}

// 解決済みの値をオブジェクトへ適用する（バインド時 / 再解決時で共通）。
// - グループなら、中の要素のうち、その項目を持つものに適用する。
// - 色は、いまのボードの明るさで選んだ色として控える（トークンを外した後も、明暗に合わせて変えるため）。
// - 文字色と文字サイズは、文字だけの要素か、図形の中の文字に適用する。
export function applyResolvedValue(
  obj: fabric.Object,
  prop: BindableProp,
  value: string | number,
  theme: Theme
): void {
  if (obj.type === 'group') {
    ;(obj as fabric.Group)
      .getObjects()
      .filter((child) => !isInstance(child))
      .forEach((child) => applyResolvedValue(child, prop, value, theme))
    obj.dirty = true
    return
  }
  if (prop === 'cornerRadius') {
    if (obj.type !== 'rect') return
    ;(obj as fabric.Rect).set({ rx: Number(value), ry: Number(value) })
    obj.dirty = true
    return
  }
  if (prop === 'fontSize' || prop === 'textFill') {
    if (isTextObject(obj)) {
      setFabricProp(obj, prop === 'fontSize' ? 'fontSize' : 'fill', value)
      fitTextWidth(obj)
      obj.dirty = true
    } else if (canHaveLabel(obj)) {
      const fill = String(value)
      const patch = prop === 'fontSize' ? { fontSize: Number(value) } : { fill, baseFill: fill }
      setLabel(obj, { ...patch, ...(prop === 'textFill' && { baseTheme: theme }) })
    }
    return
  }

  if (prop === 'strokeWidth') {
    if (holdsProperty(obj, prop)) setStrokeWidth(obj, Number(value))
  } else {
    const color = String(value)
    // 線と矢印は、軸と矢じりを同じ色に保つ
    const keys: ColorKey[] = isLinearObject(obj) ? ['fill', 'stroke'] : [prop]
    // 文字だけの要素の色は、塗りとして持つ
    if (!isTextObject(obj) && !isLinearObject(obj) && !holdsProperty(obj, prop)) return
    keys.forEach((key) => {
      setFabricProp(obj, key, color)
      rememberChosen(obj, key, color, theme)
    })
  }
  obj.dirty = true
}

// 種類が合うか。結び付けた後に種類が変わると、塗りに大きさの値が入ってしまうため確かめる
const isUsableFor = (data: TokensData, tokenId: string, prop: BindableProp): boolean =>
  data.tokens.some((t) => t.id === tokenId && PROP_ALLOWED_TYPES[prop].includes(t.type))

const hasSize = (obj: fabric.Object, size: { width: number; height: number }): boolean => {
  const { width, height } = getOuterSize(obj)
  return (
    Math.abs(width - size.width) < SIZE_EPSILON && Math.abs(height - size.height) < SIZE_EPSILON
  )
}

// グループの中の要素に値を反映する。文字の大きさなどで中身の寸法が変わったら、外側も合わせる
const resolveChildren = (
  group: fabric.Group,
  resolve: (child: fabric.Object) => boolean,
  scale: number
): boolean => {
  const children = group.getObjects()
  const sizes = children.map(getOuterSize)
  const updated = children.filter(resolve).length > 0
  if (children.every((child, i) => hasSize(child, sizes[i]))) return updated
  if (!group.data?.size) arrangeFrames(group, scale)
  // 部品は左上を基準に組み直されるため、左上を動かさない
  if (isInstance(group)) refitGroup(group)
  else refitGroupInPlace(group)
  group.setCoords()
  return updated
}

// canvas 上の tokenRefs を持つオブジェクトを走査し、各バインドプロパティを解決して反映する。
// 使えないトークン（削除/欠番/種類違い）は既存値を維持し、参照はそのまま残す（orphan）。
// 戻り値: 1つでも変更があれば true。
export function resolveTokensOnCanvas(
  canvas: fabric.Canvas,
  data: TokensData,
  mode: ModeId,
  theme: Theme
): boolean {
  let changed = false
  // scale は、線や文字も一緒に拡大縮小した部品の倍率。中身の大きさの値にも掛ける
  const resolveObject = (obj: fabric.Object, scale = 1): boolean => {
    const innerScale = scale * (obj.data?.styleScale ?? 1)
    // グループ/インスタンスの中身も対象にする（コンポーネント化してもトークン連動を保つ）
    let updated =
      obj.type === 'group' &&
      resolveChildren(obj as fabric.Group, (child) => resolveObject(child, innerScale), innerScale)
    const refs = obj.data?.tokenRefs
    for (const prop of BINDABLE_PROPS) {
      const tokenId = refs?.[prop]
      if (!tokenId || !isUsableFor(data, tokenId, prop)) continue
      const raw = resolveToken(data, tokenId, mode)
      if (raw === undefined) continue // orphan: 既存値を維持
      const value = coerceForProp(raw, prop)
      applyResolvedValue(obj, prop, typeof value === 'number' ? value * scale : value, theme)
      updated = true
    }
    // グループは描画キャッシュを持つため、中身が変わったら作り直させる
    if (updated) obj.dirty = true
    return updated
  }
  for (const obj of canvas.getObjects()) {
    if (resolveObject(obj)) changed = true
  }
  if (changed) canvas.requestRenderAll()
  return changed
}

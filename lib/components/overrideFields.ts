import type { fabric } from 'fabric'
import type { SerializedObject } from '../editor/objectGraph'
import { getPaintedColorKeys, kindOfObject } from '../editor/objectProps'
import { hasLabelText, resolveLabelFill } from '../label/shapeLabel'
import { isTextNode, isTextObject } from '../text/textTypes'
import { COMPONENT_LABELS } from './componentConstants'
import type { NodeOverride } from './componentTypes'
import { labelNodes } from './nodeLabels'
import { findNode, listEditableNodes } from './nodePaths'

// 置いた先で変えられる色
export interface OverrideColor {
  // 上書きに使う名前
  key: Exclude<keyof NodeOverride, 'text'>
  face: 'fill' | 'stroke' | 'text'
  label: string
  value: string
}

// 部品の中の要素1つ分の、置いた先で変えられるもの
export interface OverrideField {
  nodeKey: string
  label: string
  colors: OverrideColor[]
  // 文字を持たない要素には無い
  text?: string
  // 文字だけの要素か
  isTextOnly: boolean
}

const PAINT_LABELS = { fill: COMPONENT_LABELS.fillOf, stroke: COMPONENT_LABELS.strokeOf }

const asColor = (value: unknown): string => (typeof value === 'string' ? value : '')

// 要素の色が1つに決まるものは「○○の色」、塗りと線を分けて持つものは、どちらの色かを書く
const readPaint = (source: fabric.Object, shown: fabric.Object): OverrideColor[] => {
  const kind = kindOfObject(source)
  if (kind === 'image') return []
  const label = COMPONENT_LABELS.colorOf
  if (kind === 'text') return [{ key: 'fill', face: 'text', label, value: asColor(shown.fill) }]
  if (kind === 'linear' || kind === 'pen') {
    return [{ key: 'stroke', face: 'stroke', label, value: asColor(shown.stroke) }]
  }
  // 透明に変えた後も戻せるよう、元の部品にある色も出す
  const painted = [...getPaintedColorKeys(source), ...getPaintedColorKeys(shown)]
  return (['fill', 'stroke'] as const)
    .filter((key) => painted.includes(key))
    .map((key) => ({ key, face: key, label: PAINT_LABELS[key], value: asColor(shown[key]) }))
}

const hasText = (obj: fabric.Object): boolean => isTextObject(obj) || hasLabelText(obj)

const readField = (
  source: fabric.Object,
  shown: fabric.Object
): Pick<OverrideField, 'colors' | 'text'> => {
  const colors = readPaint(source, shown)
  if (!hasText(source) && !hasText(shown)) return { colors }
  if (isTextObject(shown)) return { colors, text: shown.text ?? '' }
  const textColor: OverrideColor = {
    key: 'textFill',
    face: 'text',
    label: COMPONENT_LABELS.textFillOf,
    value: resolveLabelFill(shown),
  }
  return { colors: [...colors, textColor], text: shown.data?.label?.text ?? '' }
}

// 「ここだけ変える」に出すもの。明暗やトークンで変わった後の値を出すため、ボードに置いた実物から読む。
// 変えられるものが無い要素（画像など）と、隠してある要素は含めない
export const readOverrideFields = (
  node: SerializedObject,
  instance: fabric.Object | null
): OverrideField[] => {
  const fields = listEditableNodes(node)
    .filter(({ node: raw }) => raw.visible !== false)
    .map(({ key, node: raw }) => {
      // 種類・色・data だけを見るため、保存用の形のまま調べられる
      const source = raw as unknown as fabric.Object
      const shown = (instance && findNode(instance, key)) ?? source
      return { raw, nodeKey: key, ...readField(source, shown) }
    })
    .filter(({ colors, text }) => colors.length > 0 || text !== undefined)
  const labels = labelNodes(fields.map(({ raw }) => raw))
  return fields.map(({ raw, ...field }, i) => ({
    ...field,
    label: labels[i],
    isTextOnly: isTextNode(raw),
  }))
}

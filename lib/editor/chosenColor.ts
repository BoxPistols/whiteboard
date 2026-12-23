import type { fabric } from 'fabric'
import type { Theme } from './palette'

export type ColorKey = 'fill' | 'stroke'
// 選んだときのボードの明るさ。both は、どちらの明るさのボードでも変えない色
export type ColorTone = Theme | 'both'

type ObjectData = NonNullable<fabric.Object['data']>

const KEYS = {
  fill: { color: 'baseFill', tone: 'fillTone' },
  stroke: { color: 'baseStroke', tone: 'strokeTone' },
} as const

// 選んだ色と、選んだときの明るさを控える。明暗を切り替えたときの色は、いつもここから計算し直す
export const chosenColorData = (key: ColorKey, color: string, tone: ColorTone): ObjectData => ({
  [KEYS[key].color]: color,
  [KEYS[key].tone]: tone,
})

export const rememberChosen = (
  obj: fabric.Object,
  key: ColorKey,
  color: string,
  tone: ColorTone
): void => {
  obj.data = { ...obj.data, ...chosenColorData(key, color, tone) }
}

// 塗りと線で別に持つ前のデータか（明るさを1つだけ、baseTheme に持っていた）
export const hasChosenTone = (obj: fabric.Object, key: ColorKey): boolean =>
  !!obj.data?.[KEYS[key].tone]

export interface ChosenColor {
  color: string
  tone: Theme
}

// 選んだ色と、選んだときの明るさ。分からないものと、変えないと決めたものは null
export const readChosenColor = (obj: fabric.Object, key: ColorKey): ChosenColor | null => {
  const { data } = obj
  const tone = data?.[KEYS[key].tone] ?? data?.baseTheme
  const color = data?.[KEYS[key].color] ?? obj[key]
  if (!tone || tone === 'both' || typeof color !== 'string' || !color) return null
  return { color, tone }
}

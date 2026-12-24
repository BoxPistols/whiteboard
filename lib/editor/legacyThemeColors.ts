import type { fabric } from 'fabric'
import { hexToRgb, rgbToHex } from '../colorUtils'
import { isFrameShape } from '../label/shapeLabel'
import { hasChosenTone, rememberChosen, type ColorKey } from './chosenColor'
import { FRAME_COLOR_PAIRS, SHAPE_COLOR_PAIRS, type ColorPair, type Theme } from './palette'

/**
 * RGBをHSLに変換
 */
function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  r /= 255
  g /= 255
  b /= 255

  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  let h = 0
  let s = 0
  const l = (max + min) / 2

  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)

    switch (max) {
      case r:
        h = ((g - b) / d + (g < b ? 6 : 0)) / 6
        break
      case g:
        h = ((b - r) / d + 2) / 6
        break
      case b:
        h = ((r - g) / d + 4) / 6
        break
    }
  }

  return {
    h: Math.round(h * 360),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  }
}

/**
 * HSLをRGBに変換
 */
function hslToRgb(h: number, s: number, l: number): { r: number; g: number; b: number } {
  h /= 360
  s /= 100
  l /= 100

  let r, g, b

  if (s === 0) {
    r = g = b = l
  } else {
    const hue2rgb = (p: number, q: number, t: number) => {
      if (t < 0) t += 1
      if (t > 1) t -= 1
      if (t < 1 / 6) return p + (q - p) * 6 * t
      if (t < 1 / 2) return q
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6
      return p
    }

    const q = l < 0.5 ? l * (1 + s) : l + s - l * s
    const p = 2 * l - q

    r = hue2rgb(p, q, h + 1 / 3)
    g = hue2rgb(p, q, h)
    b = hue2rgb(p, q, h - 1 / 3)
  }

  return {
    r: Math.round(r * 255),
    g: Math.round(g * 255),
    b: Math.round(b * 255),
  }
}

/**
 * HEXをHSLに変換
 */
function hexToHsl(hex: string): { h: number; s: number; l: number } | null {
  const rgb = hexToRgb(hex)
  if (!rgb) return null
  return rgbToHsl(rgb.r, rgb.g, rgb.b)
}

/**
 * HSLをHEXに変換
 */
function hslToHex(h: number, s: number, l: number): string {
  const rgb = hslToRgb(h, s, l)
  return rgbToHex(rgb.r, rgb.g, rgb.b)
}

/**
 * lightモードのカラーからdarkモードのカラーを自動生成
 * 明度を反転させつつ、彩度を微調整することで自然なdark modeカラーを生成
 */
function generateDarkModeColor(lightHex: string): string {
  const hsl = hexToHsl(lightHex)
  if (!hsl) return lightHex

  // 明度を反転（100 - l）して、ダークモードに適した明度に調整
  // 明るい色（l > 50）は暗く、暗い色（l < 50）は明るくする
  let newLightness: number

  if (hsl.l > 90) {
    // 非常に明るい色（50-90番台）→ 中程度の暗さ（600-800番台）
    newLightness = 20 + (100 - hsl.l) * 2
  } else if (hsl.l > 70) {
    // 明るい色（100-300番台）→ 暗い色（700-900番台）
    newLightness = 15 + (100 - hsl.l) * 1.5
  } else if (hsl.l > 50) {
    // やや明るい色（400番台）→ やや暗い色（600番台）
    newLightness = 25 + (100 - hsl.l) * 1.2
  } else if (hsl.l > 30) {
    // やや暗い色（500-600番台）→ やや明るい色（400-500番台）
    newLightness = 40 + (50 - hsl.l) * 1.5
  } else {
    // 暗い色（700-900番台）→ 明るい色（200-400番台）
    newLightness = 50 + (50 - hsl.l) * 2
  }

  // 明度を0-100の範囲に制限
  newLightness = Math.max(10, Math.min(90, newLightness))

  // 彩度を微調整（ダークモードでは彩度をやや抑える）
  const newSaturation = Math.max(0, Math.min(100, hsl.s * 0.9))

  return hslToHex(hsl.h, newSaturation, newLightness)
}

/**
 * darkモードのカラーからlightモードのカラーを自動生成
 */
function generateLightModeColor(darkHex: string): string {
  const hsl = hexToHsl(darkHex)
  if (!hsl) return darkHex

  // darkモードの色から明度を反転
  // 基本的には 100 - lightness だが、極端な変換を避けるため調整
  let newLightness: number

  if (hsl.l < 20) {
    // 非常に暗い色（900番台） → 非常に明るい色（50-100番台）
    newLightness = 90 + (20 - hsl.l) * 0.5
  } else if (hsl.l < 35) {
    // 暗い色（700-800番台） → 明るい色（200-300番台）
    newLightness = 75 + (35 - hsl.l) * 1
  } else if (hsl.l < 50) {
    // やや暗い色（500-600番台） → やや明るい色（400-500番台）
    newLightness = 60 + (50 - hsl.l) * 1.2
  } else if (hsl.l < 70) {
    // やや明るい色（300-400番台） → やや暗い色（600-700番台）
    newLightness = 50 - (hsl.l - 50) * 1.2
  } else {
    // 明るい色（100-200番台） → 暗い色（800-900番台）
    newLightness = 35 - (hsl.l - 70) * 1
  }

  newLightness = Math.max(10, Math.min(95, newLightness))

  // 彩度をやや上げる
  const newSaturation = Math.max(0, Math.min(100, hsl.s * 1.1))

  return hslToHex(hsl.h, newSaturation, newLightness)
}

/**
 * 色がどのテーマに適しているかを判定
 * 明度が50以上ならlight、50未満ならdark
 */
function detectColorTheme(hex: string): 'light' | 'dark' {
  const hsl = hexToHsl(hex)
  if (!hsl) return 'light'
  return hsl.l >= 50 ? 'light' : 'dark'
}

// 以前の版が、明暗を切り替えたときに使っていた変え方。
// 保存されているボードの色が、選んだ色か、この計算で変わった色かを見分けるためだけに使う
export function convertColorBefore(color: string, targetTheme: 'light' | 'dark'): string {
  // transparentや特殊な色はそのまま返す
  if (color === 'transparent' || color === '') return color

  const currentTheme = detectColorTheme(color)

  // すでに適切なテーマならそのまま返す
  if (currentTheme === targetTheme) return color

  // テーマに応じて変換
  return targetTheme === 'dark' ? generateDarkModeColor(color) : generateLightModeColor(color)
}

// 初期色は、塗りか線かによらず、対の色に置き換えていた
const findPairBefore = (isFrame: boolean, color: string): ColorPair | undefined => {
  const { fill, stroke } = isFrame ? FRAME_COLOR_PAIRS : SHAPE_COLOR_PAIRS
  const key = color.toUpperCase()
  return [...fill, ...stroke].find((p) => p.light === key || p.dark === key)
}

const isSame = (a: string, b: string): boolean => a.toUpperCase() === b.toUpperCase()

const DEFAULT_TEXT_COLORS = new Set(['#000000', '#FFFFFF'])

// いまの色が、選んだ色そのものか、選んだ色から前の計算で作られた色か
const isMadeFrom = (current: string, chosen: string, pair: ColorPair | undefined): boolean => {
  const made = pair
    ? [pair.light, pair.dark]
    : [convertColorBefore(chosen, 'light'), convertColorBefore(chosen, 'dark')]
  return (
    [chosen, ...made].some((color) => isSame(color, current)) ||
    // 文字の白・黒は、後ろの色に合わせて入れ替わっていた
    [chosen, current].every((color) => DEFAULT_TEXT_COLORS.has(color.toUpperCase()))
  )
}

const adoptColor = (obj: fabric.Object, key: ColorKey, boardTone: Theme): void => {
  const { data } = obj
  const current = obj[key]
  if (!data || hasChosenTone(obj, key)) return
  if (typeof current !== 'string' || !current || current === 'transparent') return
  const chosen = data[key === 'fill' ? 'baseFill' : 'baseStroke']
  const pair = chosen ? findPairBefore(isFrameShape(obj), chosen) : undefined
  if (!chosen || !isMadeFrom(current, chosen, pair)) {
    // 選んだ色が残っていないときは、いま見えている色を、いまのボードで選んだ色とみなす
    if (data.baseTheme) rememberChosen(obj, key, current, boardTone)
    return
  }
  // 塗りだけにトークンを使った図形などは、線の色はそのままで、明るさだけが書き換わっていた。
  // 初期色なら、どちらのボードで描いたものかが、色から分かる
  const pairTone = pair && (isSame(pair.light, chosen) ? 'light' : 'dark')
  const tone = isSame(current, chosen) ? (data.baseTheme ?? pairTone) : (pairTone ?? data.baseTheme)
  if (tone) rememberChosen(obj, key, chosen, tone)
}

// 塗りと線の明るさを1つで持っていた頃の要素を、いまの形に直す。明暗で変わった後の色が
// 入っていれば、選んだ色を見つけて控える。明るさが残っていないもの（部品の中だけ変えた色など）は変えない
export const adoptLegacyColors = (obj: fabric.Object, boardTone: Theme): void => {
  adoptColor(obj, 'fill', boardTone)
  adoptColor(obj, 'stroke', boardTone)
}

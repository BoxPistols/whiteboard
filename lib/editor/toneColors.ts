import {
  contrastBetween,
  formatRgba,
  fromOklch,
  readRgba,
  toOklch,
  type Oklch,
  type Rgba,
} from '../colorUtils'

// 線・文字を見分けられる、後ろの色との最小の差
export const MIN_INK_CONTRAST = 3
// ボードの色との差がこれより小さく、鮮やかでない塗りを、「ボードに近い、うすい色」とみなす
const PALE_CONTRAST = 2
const PALE_CHROMA = 0.115
// 変えた後の塗りも、ボードとの境目が分かるようにする
const MIN_FILL_CONTRAST = 1.15

const WHITE: Rgba = { r: 255, g: 255, b: 255, a: 1 }
const BLACK: Rgba = { r: 0, g: 0, b: 0, a: 1 }
const SEARCH_STEPS = 16

// 色合いを保ったまま、後ろの色との差が ratio になる明るさを探す
const shiftToContrast = (
  { c, h }: Oklch,
  behind: Rgba,
  ratio: number,
  direction: 'lighter' | 'darker'
): Rgba => {
  const edge = direction === 'lighter' ? 1 : 0
  let [near, far] = [toOklch(behind).l, edge]
  for (let i = 0; i < SEARCH_STEPS; i += 1) {
    const l = (near + far) / 2
    if (contrastBetween(fromOklch({ l, c, h }), behind) < ratio) near = l
    else far = l
  }
  return fromOklch({ l: far, c, h })
}

// 選んだときとは明るさの違うボードでの、塗りの色。
// ボードに近いうすい色だけを、もう片方のボードにも同じくらいなじむ明るさにする。鮮やかな色と濃い色は変えない
export const adaptFill = (color: string, from: Rgba, to: Rgba): string => {
  const rgba = readRgba(color)
  if (!rgba) return color
  const oklch = toOklch(rgba)
  const contrast = contrastBetween(rgba, from)
  if (contrast >= PALE_CONTRAST || oklch.c >= PALE_CHROMA) return color
  const boardLightness = toOklch(from).l
  const isDarkBoard = boardLightness < toOklch(to).l
  // 暗いボードでは、ボードより明るい側に置く。明るいボードでは、暗いボードより濃かった色だけを白い側に置く
  const direction = !isDarkBoard || oklch.l < boardLightness ? 'lighter' : 'darker'
  const next = shiftToContrast(oklch, to, Math.max(contrast, MIN_FILL_CONTRAST), direction)
  return formatRgba({ ...next, a: rgba.a })
}

// 選んだときとは後ろの色が変わったときの、線・文字の色。
// 見分けられるならそのまま、見分けられなければ、選んだときと同じくらいはっきり見える明るさにする
export const adaptInk = (color: string, before: Rgba, after: Rgba): string => {
  const rgba = readRgba(color)
  if (!rgba || contrastBetween(before, after) === 1) return color
  if (contrastBetween(rgba, after) >= MIN_INK_CONTRAST) return color
  const isLighter = contrastBetween(WHITE, after) >= contrastBetween(BLACK, after)
  const next = shiftToContrast(
    toOklch(rgba),
    after,
    Math.max(contrastBetween(rgba, before), MIN_INK_CONTRAST),
    isLighter ? 'lighter' : 'darker'
  )
  return formatRgba({ ...next, a: rgba.a })
}

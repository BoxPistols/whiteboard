// 色の読み書きと、明るさ・差の計算

/**
 * HEXをRGBに変換
 */
export function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex)
  return result
    ? {
        r: parseInt(result[1], 16),
        g: parseInt(result[2], 16),
        b: parseInt(result[3], 16),
      }
    : null
}

/**
 * HEXとアルファ値からRGBA文字列を生成
 */
export function hexToRgba(hex: string, alpha: number): string {
  const rgb = hexToRgb(hex)
  if (!rgb) return `rgba(0, 0, 0, ${alpha})`
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`
}

/**
 * RGBA文字列からコンポーネントを抽出
 */
export function parseRgba(rgba: string): { r: number; g: number; b: number; a: number } | null {
  const match = rgba.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/)
  if (!match) return null
  return {
    r: parseInt(match[1], 10),
    g: parseInt(match[2], 10),
    b: parseInt(match[3], 10),
    a: match[4] !== undefined ? parseFloat(match[4]) : 1,
  }
}

export interface Rgba {
  r: number
  g: number
  b: number
  a: number
}

const HEX_COLOR = /^#(?:[a-f\d]{3}|[a-f\d]{6}|[a-f\d]{8})$/i

// 色の文字列を読む。透明と、読めない書き方（色の名前など）は null
export const readRgba = (color: unknown): Rgba | null => {
  if (typeof color !== 'string' || color === '' || color === 'transparent') return null
  if (!HEX_COLOR.test(color)) return parseRgba(color)
  const digits = color.length === 4 ? color.replace(/[a-f\d]/gi, '$&$&') : color
  const rgb = hexToRgb(digits.slice(0, 7))
  const a = digits.length === 9 ? parseInt(digits.slice(7), 16) / 255 : 1
  return rgb && { ...rgb, a }
}

/**
 * 色文字列（HEX、RGBA、RGB）を解析してHEXとアルファ値を返す
 */
export function parseColor(color: string): { hex: string; alpha: number } {
  if (!color || color === 'transparent') {
    return { hex: '#000000', alpha: 0 }
  }

  // HEX形式
  if (color.startsWith('#')) {
    return { hex: color.toUpperCase(), alpha: 1 }
  }

  // RGBA/RGB形式
  const rgba = parseRgba(color)
  if (rgba) {
    const hex = rgbToHex(rgba.r, rgba.g, rgba.b)
    return { hex, alpha: rgba.a }
  }

  return { hex: '#000000', alpha: 1 }
}

/**
 * RGBをHEXに変換
 */
export function rgbToHex(r: number, g: number, b: number): string {
  return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1).toUpperCase()
}

const toChannel = (value: number): number => Math.round(Math.min(1, Math.max(0, value)) * 255)

const toLinear = (channel: number): number => {
  const c = channel / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}
const fromLinear = (c: number): number =>
  c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055

// 半透明の色を、下の色に重ねたときに見える色
export const mixOver = (top: Rgba | null, base: Rgba): Rgba => {
  if (!top) return base
  const mix = (a: number, b: number) => a * top.a + b * (1 - top.a)
  return { r: mix(top.r, base.r), g: mix(top.g, base.g), b: mix(top.b, base.b), a: 1 }
}

// 白い文字と黒い文字のどちらが読みやすいかで分ける、色の明るさ
const LUMINANCE_THRESHOLD = 0.5

export const isDarkColor = ({ r, g, b }: Rgba): boolean =>
  (0.299 * r + 0.587 * g + 0.114 * b) / 255 < LUMINANCE_THRESHOLD

const luminanceOf = ({ r, g, b }: Rgba): number =>
  0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b)

// 2つの色の差（WCAG のコントラスト比）。1 なら同じ明るさで、3 以上あれば線や大きな文字を見分けられる
export const contrastBetween = (a: Rgba, b: Rgba): number => {
  const [x, y] = [luminanceOf(a), luminanceOf(b)]
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

// 明るさの感じ方が均一な色の表し方（oklch）。l は明るさ、c は鮮やかさ、h は色合い
export interface Oklch {
  l: number
  c: number
  h: number
}

export const toOklch = (color: Rgba): Oklch => {
  const [r, g, b] = [toLinear(color.r), toLinear(color.g), toLinear(color.b)]
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const x = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const y = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  return {
    l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    c: Math.hypot(x, y),
    h: Math.atan2(y, x),
  }
}

const oklchToLinear = ({ l, c, h }: Oklch): [number, number, number] => {
  const [x, y] = [c * Math.cos(h), c * Math.sin(h)]
  const lc = (l + 0.3963377774 * x + 0.2158037573 * y) ** 3
  const mc = (l - 0.1055613458 * x - 0.0638541728 * y) ** 3
  const sc = (l - 0.0894841775 * x - 1.291485548 * y) ** 3
  return [
    4.0767416621 * lc - 3.3077115913 * mc + 0.2309699292 * sc,
    -1.2684380046 * lc + 2.6097574011 * mc - 0.3413193965 * sc,
    -0.0041960863 * lc - 0.7034186147 * mc + 1.707614701 * sc,
  ]
}

const GAMUT_EPSILON = 0.0005
const SEARCH_STEPS = 20

// 画面に出せない鮮やかさは、明るさと色合いを保ったまま、出せる所まで落とす
export const fromOklch = (color: Oklch, a = 1): Rgba => {
  const isShowable = (c: number) =>
    oklchToLinear({ ...color, c }).every((v) => v >= -GAMUT_EPSILON && v <= 1 + GAMUT_EPSILON)
  let c = color.c
  if (!isShowable(c)) {
    let [low, high] = [0, c]
    for (let i = 0; i < SEARCH_STEPS; i += 1) {
      const middle = (low + high) / 2
      if (isShowable(middle)) low = middle
      else high = middle
    }
    c = low
  }
  const [r, g, b] = oklchToLinear({ ...color, c }).map((v) => toChannel(fromLinear(Math.max(0, v))))
  return { r, g, b, a }
}

export const formatRgba = ({ r, g, b, a }: Rgba): string => {
  const hex = rgbToHex(r, g, b)
  return a === 1 ? hex : hexToRgba(hex, a)
}

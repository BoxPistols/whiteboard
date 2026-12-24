import { hexToRgba, rgbToHex } from '../colorUtils'
import { TRANSPARENT } from '../editor/swatches'
import type { TokenType, TokenValue } from './tokenTypes'

// DTCG の値は、ツールによって書き方が違う。色は '#rrggbb' か 'rgba(…)'、大きさは数値にそろえる。
// 読み取れない値には null を返す

// ブラウザの既定の文字の大きさ
const REM_IN_PX = 16
const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i
const RGB = /^rgba?\(([^()]+)\)$/i
const SIZE = /^([+-]?(?:\d+\.?\d*|\.\d+))(px|rem|em)?$/i

export type DTCGNode = { [key: string]: unknown }

export const isNode = (value: unknown): value is DTCGNode =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const round = (value: number): number => Math.round(value * 100) / 100

const clamp = (value: number, max: number): number => Math.min(max, Math.max(0, value))

const withAlpha = (hex: string, alpha: number): string =>
  alpha >= 1 ? hex : hexToRgba(hex, round(Math.max(0, alpha)))

const readHex = (value: string): string | null => {
  if (!HEX.test(value)) return null
  const digits = value.slice(1)
  const full = digits.length < 6 ? [...digits].map((d) => d + d).join('') : digits
  const alpha = full.length === 8 ? parseInt(full.slice(6), 16) / 255 : 1
  return withAlpha(`#${full.slice(0, 6)}`, alpha)
}

// 「50%」のような割合は、max に対する量にする
const readAmount = (text: string, max: number): number =>
  text.endsWith('%') ? (parseFloat(text) / 100) * max : Number(text)

const readRgb = (value: string): string | null => {
  const [, body = ''] = RGB.exec(value) ?? []
  const parts = body.split(/[\s,/]+/).filter(Boolean)
  const channels = parts.slice(0, 3).map((part) => clamp(readAmount(part, 255), 255))
  const alpha = parts[3] === undefined ? 1 : readAmount(parts[3], 1)
  if (channels.length < 3 || [...channels, alpha].some(Number.isNaN)) return null
  const [r, g, b] = channels.map(Math.round)
  return withAlpha(rgbToHex(r, g, b), alpha)
}

// { colorSpace, components: [0〜1 の3つ], alpha, hex } の形
const readColorObject = ({ colorSpace, components, alpha, hex }: DTCGNode): string | null => {
  const opacity = typeof alpha === 'number' ? alpha : 1
  const solid = typeof hex === 'string' ? readHex(hex) : null
  if (solid) return withAlpha(solid, opacity)
  if (colorSpace !== 'srgb' || !Array.isArray(components) || components.length < 3) return null
  const [r, g, b] = components.map((c) =>
    typeof c === 'number' ? Math.round(clamp(c, 1) * 255) : 0
  )
  return withAlpha(rgbToHex(r, g, b), opacity)
}

const readColor = (value: unknown): string | null => {
  if (isNode(value)) return readColorObject(value)
  if (typeof value !== 'string') return null
  const text = value.trim()
  return text === TRANSPARENT ? text : (readHex(text) ?? readRgb(text))
}

const readSize = (value: unknown): number | null => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (isNode(value)) return readSize(`${value.value}${value.unit ?? ''}`)
  const [, amount, unit = 'px'] = (typeof value === 'string' && SIZE.exec(value.trim())) || []
  if (amount === undefined) return null
  return unit.toLowerCase() === 'px' ? Number(amount) : round(Number(amount) * REM_IN_PX)
}

export const readValue = (type: TokenType, value: unknown): TokenValue | null =>
  type === 'color' ? readColor(value) : readSize(value)

// 種類の書かれていないトークンは、値の形から見分ける
export const inferType = (value: unknown): TokenType | undefined => {
  if (readColor(value) !== null) return 'color'
  if (typeof value === 'number') return 'number'
  return readSize(value) === null ? undefined : 'dimension'
}

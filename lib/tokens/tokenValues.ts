import { parseColor } from '../colorUtils'
import { TRANSPARENT } from '../editor/swatches'
import { TOKEN_LABELS } from './tokenConstants'
import type { DesignToken, ModeId, TokenValue } from './tokenTypes'

// 大きさの値を数値にする（'4px' は 4）。読めない値は 0
export const toNumber = (value: TokenValue): number => {
  const number = typeof value === 'number' ? value : parseFloat(value)
  return Number.isFinite(number) ? number : 0
}

// 一覧に出す短い表記。半透明の色には、濃さを添える
export const formatTokenValue = (type: DesignToken['type'], value: TokenValue): string => {
  if (type !== 'color') return String(toNumber(value))
  if (value === TRANSPARENT) return TOKEN_LABELS.transparent
  const { hex, alpha } = parseColor(String(value))
  return alpha === 1 ? hex : `${hex} ${Math.round(alpha * 100)}%`
}

// 明暗で値が違うか
export const hasModeDifference = (token: DesignToken, modeIds: ModeId[]): boolean =>
  new Set(modeIds.map((id) => token.values[id])).size > 1

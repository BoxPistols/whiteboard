import { parseColor } from '../colorUtils'
import { COLOR_LABELS, PANEL_LABELS } from './labels'

export interface Swatch {
  name: string
  value: string
}

export const TRANSPARENT = 'transparent'

// 色の見本。1行に7色ずつ、無彩色・淡い色・基本の色・濃い色の順に並べる
export const BASIC_SWATCHES: Swatch[] = [
  { name: '透明', value: TRANSPARENT },
  { name: '白', value: '#FFFFFF' },
  { name: '明るい灰', value: '#D6D6D9' },
  { name: '灰', value: '#9B9BA1' },
  { name: '濃い灰', value: '#57575C' },
  { name: '墨', value: '#2C2C2F' },
  { name: '黒', value: '#000000' },
  { name: '淡い赤', value: '#FBD0CE' },
  { name: '淡い橙', value: '#FFD9B0' },
  { name: '淡い黄', value: '#FEF3B5' },
  { name: '淡い緑', value: '#CDEBCB' },
  { name: '淡い青', value: '#C7E0FB' },
  { name: '淡い紫', value: '#DDD3F7' },
  { name: '淡い桃', value: '#FBCFDD' },
  { name: '赤', value: '#E5484D' },
  { name: '橙', value: '#F2762E' },
  { name: '黄', value: '#F2C230' },
  { name: '緑', value: '#3BA55D' },
  { name: '青', value: '#2E7DE1' },
  { name: '紫', value: '#8058D5' },
  { name: '桃', value: '#DE4F8C' },
  { name: '濃い赤', value: '#9F1F27' },
  { name: '濃い橙', value: '#A3440B' },
  { name: '濃い黄', value: '#806000' },
  { name: '濃い緑', value: '#1B6638' },
  { name: '濃い青', value: '#1B4C94' },
  { name: '濃い紫', value: '#4C3291' },
  { name: '濃い桃', value: '#94215A' },
]

export const SWATCH_COLUMNS = 7

// 色を言葉で表す。見本にある色は見本の名前、無ければ番号。透けているときは不透明度を添える
export const describeColor = (
  color: string | undefined,
  swatches: readonly Swatch[] = BASIC_SWATCHES
): string => {
  if (color === undefined) return PANEL_LABELS.mixed
  const { hex, alpha } = parseColor(color)
  if (alpha === 0) return COLOR_LABELS.transparent
  const name = swatches.find((s) => s.value === hex)?.name ?? hex
  return alpha === 1 ? name : `${name} ${Math.round(alpha * 100)}%`
}

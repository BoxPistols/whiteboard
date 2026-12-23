import { fabric } from 'fabric'

export const STICKY_SIZE = 180

// 付箋の色。どれも黒い文字が読める明るさにそろえている
export const STICKY_COLORS = [
  { name: '黄', value: '#FEF3B5' },
  { name: '橙', value: '#FFD9B0' },
  { name: '桃', value: '#FBCFDD' },
  { name: '紫', value: '#DDD3F7' },
  { name: '青', value: '#C7E0FB' },
  { name: '緑', value: '#CDEBCB' },
  { name: '灰', value: '#E5E7EB' },
] as const

const STICKY_RADIUS = 4
const STICKY_BORDER = 'rgba(0,0,0,0.08)'
const STICKY_SHADOW = { color: 'rgba(0,0,0,0.15)', blur: 8, offsetX: 0, offsetY: 2 }

export const createSticky = (
  center: { x: number; y: number },
  color: string,
  size = STICKY_SIZE
): fabric.Rect =>
  new fabric.Rect({
    left: center.x - size / 2,
    top: center.y - size / 2,
    width: size,
    height: size,
    fill: color,
    rx: STICKY_RADIUS,
    ry: STICKY_RADIUS,
    stroke: STICKY_BORDER,
    strokeWidth: 1,
    shadow: new fabric.Shadow(STICKY_SHADOW),
    data: { id: crypto.randomUUID(), type: 'sticky', stickyColor: color, minHeight: size },
  })

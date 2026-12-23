import type { fabric } from 'fabric'
import type { NodeType } from '@/types'
import { isArrowObject } from '../geometry/linear'

export const nodeTypeOf = (obj: fabric.Object): NodeType => {
  if (obj.data?.type === 'instance') return 'INSTANCE'
  if (obj.data?.type === 'sticky') return 'STICKY'
  if (obj.data?.type === 'frame' || obj.data?.frame) return 'SECTION'
  if (isArrowObject(obj)) return obj.data?.heads === 'none' ? 'LINE' : 'ARROW'
  switch (obj.type) {
    case 'rect':
      return 'RECTANGLE'
    case 'circle':
    case 'ellipse':
      return 'ELLIPSE'
    case 'line':
      return 'LINE'
    case 'i-text':
    case 'text':
    case 'textbox':
      return 'TEXT'
    case 'polygon':
      return 'POLYGON'
    case 'group':
      return 'GROUP'
    default:
      return 'VECTOR'
  }
}

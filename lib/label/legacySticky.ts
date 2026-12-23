import type { SerializedObject } from '../editor/objectGraph'
import { LABEL_FONT_SIZE } from './shapeLabel'
import { STICKY_SIZE } from '../editor/sticky'

const DEFAULT_TEXT_COLORS = new Set(['#000000', '#000', 'black', '#ffffff', '#fff', 'white'])

const numberOr = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback

// まとめて作った付箋。文字の行の高さが以前と違うため、開くときに、文字が収まる高さまで伸ばす
const merged = new WeakSet<SerializedObject>()

export const isMergedSticky = (node: SerializedObject): boolean => merged.has(node)

const mergePair = (bg: SerializedObject, text: SerializedObject | undefined): SerializedObject => {
  const { stickyId: _id, stickyRole: _role, stickyMinHeight, ...data } = bg.data ?? {}
  const scaleX = numberOr(bg.scaleX, 1)
  const scaleY = numberOr(bg.scaleY, 1)
  const fill = typeof text?.fill === 'string' ? text.fill : undefined
  const { fill: textFill, fontSize } = text?.data?.tokenRefs ?? {}
  const sticky: SerializedObject = {
    ...bg,
    width: numberOr(bg.width, STICKY_SIZE) * scaleX,
    height: numberOr(bg.height, STICKY_SIZE) * scaleY,
    scaleX: 1,
    scaleY: 1,
    data: {
      ...data,
      type: 'sticky',
      minHeight: (stickyMinHeight ?? STICKY_SIZE) * scaleY,
      ...((textFill || fontSize) && {
        tokenRefs: {
          ...data.tokenRefs,
          ...(textFill && { textFill }),
          ...(fontSize && { fontSize }),
        },
      }),
      label: {
        text: typeof text?.text === 'string' ? text.text : '',
        fontSize: numberOr(text?.fontSize, LABEL_FONT_SIZE) * numberOr(text?.scaleY, 1),
        align: 'left',
        isTop: true,
        // 既定の白/黒は、以後も背景に合わせて自動で選ばせる
        ...(fill && !DEFAULT_TEXT_COLORS.has(fill.toLowerCase()) && { fill }),
        ...(text?.data?.nodeId && { legacyNodeId: text.data.nodeId }),
      },
    },
  }
  merged.add(sticky)
  return sticky
}

// 背景と本文が別要素だった旧形式の付箋を、文字を持つ1つの図形にまとめる
export const mergeLegacyStickies = (objects: SerializedObject[]): SerializedObject[] => {
  const texts = new Map<string, SerializedObject>()
  const backgrounds = new Set<string>()
  objects.forEach((o) => {
    const { stickyId, stickyRole } = o.data ?? {}
    if (stickyId && stickyRole === 'text') texts.set(stickyId, o)
    if (stickyId && stickyRole === 'bg') backgrounds.add(stickyId)
  })
  return objects.flatMap((o) => {
    const { stickyId = '', stickyRole } = o.data ?? {}
    if (stickyRole === 'bg') return [mergePair(o, texts.get(stickyId))]
    if (stickyRole === 'text') {
      if (backgrounds.has(stickyId)) return []
      // 背景を失った本文は、ふつうの文字として残す
      const { stickyId: _id, stickyRole: _role, type: _type, ...data } = o.data ?? {}
      return [{ ...o, data }]
    }
    return [o.objects ? { ...o, objects: mergeLegacyStickies(o.objects) } : o]
  })
}

// 保存済みのページデータを、現在の形式にそろえる
export const migrateCanvasJson = <T extends { objects?: unknown }>(json: T): T =>
  Array.isArray(json.objects)
    ? { ...json, objects: mergeLegacyStickies(json.objects as SerializedObject[]) }
    : json

import type { fabric } from 'fabric'
import type { Layer } from '@/types'
import { createLayersFor } from '../editor/layerFactory'
import { isFrame } from '../frames/frames'
import type { ComponentDefinition } from './componentTypes'

interface RestoreOptions {
  layers: Layer[]
  components: ComponentDefinition[]
  parentId?: string | null
}

// ボードに出す部品の中身を、ふつうの要素に戻し、レイヤーを作って返す。
// フレームだった図形はフレームに戻し、名前と、中身との親子も元どおりにする
export const restoreNodes = (
  items: fabric.Object[],
  { layers, components, parentId }: RestoreOptions
): Layer[] => {
  const frameOf = new Map<string, string>()
  const created = items.reduce<Layer[]>((made, item) => {
    const { frame, ...data } = item.data ?? {}
    if (frame) {
      const { layout, members } = frame
      item.data = { ...data, type: 'frame', ...(layout && { layout, layoutOrder: members }) }
    }
    const [layer, ...inside] = createLayersFor(item, {
      ...(frame && { name: data.name }),
      parentId,
      existing: [...made, ...layers],
      components,
    })
    // フレームは見出しにも名前を描くため、要素の方にも持たせる
    if (isFrame(item)) item.data = { ...item.data, name: layer.name }
    frame?.members.forEach((id) => frameOf.set(id, layer.id))
    return [layer, ...inside, ...made]
  }, [])
  return created.map((l) => {
    const frameId = frameOf.get(l.objectId)
    return frameId ? { ...l, parentId: frameId } : l
  })
}

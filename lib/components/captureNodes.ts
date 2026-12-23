import type { fabric } from 'fabric'
import type { Layer } from '@/types'
import { isAutoNamed } from '../editor/layerNames'
import { serializeObject, type SerializedObject } from '../editor/objectGraph'
import { sortAlong } from '../frames/frameLayout'
import { isFrame, pickFrameMembers } from '../frames/frames'
import { getSceneBox } from '../geometry/absolute'
import type { ComponentDefinition } from './componentTypes'
import { componentNameOf, isNamedAfter } from './instanceNames'

interface Board {
  layers: Layer[]
  components: ComponentDefinition[]
}

// ボードの要素を、部品の中身にするために書き出す。レイヤーの一覧にだけある、
// 利用者が付けた名前と、フレームの中身がどれかも持たせる
export const captureNodes = (
  objects: fabric.Object[],
  { layers, components }: Board
): SerializedObject[] => {
  const layerOf = new Map(layers.map((l) => [l.objectId, l]))
  // 自動で付いた名前と、部品の名前から付いた名前は、ボードに戻すときに付け直せるため持たせない
  const ownNameOf = ({ data }: SerializedObject): string | undefined => {
    const layer = layerOf.get(data?.id ?? '')
    if (!layer) return data?.name
    const componentName = componentNameOf(data, components)
    const isDerived = componentName !== undefined && isNamedAfter(layer.name, componentName)
    return isAutoNamed(layer) || isDerived ? undefined : layer.name
  }
  const withName = (node: SerializedObject): SerializedObject => {
    const { name: _name, ...data } = node.data ?? {}
    const name = ownNameOf(node)
    return {
      ...node,
      data: { ...data, ...(name && { name }) },
      // 部品の中の部品の中身は、元の部品のもの
      ...(node.objects && !data.componentId && { objects: node.objects.map(withName) }),
    }
  }
  // 並べる順は、いまの位置で決まる。置いた先で大きさが変わっても入れ替わらないよう、ここで控える
  const asFrameRole = (frame: fabric.Object, node: SerializedObject): SerializedObject => {
    const { type: _type, layout, ...data } = node.data ?? {}
    const members = pickFrameMembers(objects, layers, frame)
    const ordered = layout ? sortAlong(layout, members, getSceneBox) : members
    const role = {
      ...(layout && { layout }),
      members: ordered.flatMap((o) => o.data?.id ?? []),
    }
    return { ...node, data: { ...data, frame: role } }
  }
  return objects.map((obj) => {
    const node = withName(serializeObject(obj))
    return isFrame(obj) ? asFrameRole(obj, node) : node
  })
}

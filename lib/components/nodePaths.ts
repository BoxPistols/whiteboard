import type { fabric } from 'fabric'
import type { SerializedObject } from '../editor/objectGraph'
import { remapConnectorEnds } from '../connectors/connectors'

// 部品の中の要素の指し方。入れ子のインスタンスの中は「インスタンスの nodeId/中の nodeId」という経路で表す
const PATH_SEPARATOR = '/'

export interface EditableNode {
  key: string
  node: SerializedObject
}

export const isInstance = (obj: fabric.Object | null | undefined): obj is fabric.Group =>
  obj?.data?.type === 'instance'

const isInstanceNode = (node: SerializedObject): boolean => node.data?.type === 'instance'

const childrenOf = (obj: fabric.Object): fabric.Object[] =>
  obj.type === 'group' ? (obj as fabric.Group).getObjects() : []

// 上書きできる要素の一覧（グループ自身は含めない）
export const listEditableNodes = (node: SerializedObject, prefix = ''): EditableNode[] =>
  (node.objects ?? []).flatMap((child) => {
    const key = `${prefix}${child.data?.nodeId ?? ''}`
    if (!child.objects) return [{ key, node: child }]
    return listEditableNodes(child, isInstanceNode(child) ? `${key}${PATH_SEPARATOR}` : prefix)
  })

// インスタンスの中の要素から、上書きに使うキーを求める
export const getNodeKey = (instance: fabric.Object, obj: fabric.Object): string | null => {
  const path = [obj.data?.nodeId]
  let parent = obj.group
  while (parent && parent !== instance) {
    if (isInstance(parent)) path.unshift(parent.data?.nodeId)
    parent = parent.group
  }
  return parent && path.every(Boolean) ? path.join(PATH_SEPARATOR) : null
}

const isNode = (obj: fabric.Object, nodeId: string): boolean =>
  obj.data?.nodeId === nodeId || obj.data?.label?.legacyNodeId === nodeId

const search = (
  root: fabric.Object,
  nodeId: string,
  isDeep: boolean
): fabric.Object | undefined => {
  for (const child of childrenOf(root)) {
    if (isNode(child, nodeId)) return child
    const found = !isDeep && isInstance(child) ? undefined : search(child, nodeId, isDeep)
    if (found) return found
  }
  return undefined
}

export const findNode = (instance: fabric.Object, key: string): fabric.Object | undefined => {
  const [head, ...rest] = key.split(PATH_SEPARATOR)
  const found = search(instance, head, false)
  if (rest.length > 0) return found && findNode(found, rest.join(PATH_SEPARATOR))
  // 経路を持たない古い上書きは、入れ子の中まで探す
  return found ?? search(instance, head, true)
}

// 部品の中ではフレームとして働かないため、ふつうの図形にする
const withoutFrameRole = (data: NonNullable<fabric.Object['data']>) => {
  if (data.type !== 'frame') return data
  const { type: _type, name: _name, layout: _layout, ...rest } = data
  return rest
}

// 要素IDを外し、版をまたいで対応付ける nodeId を付ける。線の接続先も nodeId で表す。
// 既存の nodeId は保ち、上書きを引き継ぐ。入れ子のインスタンスの中身は、元の部品のものなので触らない
export const normalizeNodes = (root: SerializedObject): SerializedObject => {
  const used = new Set<string>()
  const ids = new Map<string, string>()
  const assign = (node: SerializedObject): SerializedObject => {
    const { id, ...data } = withoutFrameRole(node.data ?? {})
    const nodeId = data.nodeId && !used.has(data.nodeId) ? data.nodeId : crypto.randomUUID()
    used.add(nodeId)
    if (id) ids.set(id, nodeId)
    if (data.nodeId && !ids.has(data.nodeId)) ids.set(data.nodeId, nodeId)
    return {
      ...node,
      data: { ...data, nodeId },
      ...(node.objects && !isInstanceNode(node) && { objects: node.objects.map(assign) }),
    }
  }
  const relink = (node: SerializedObject): SerializedObject => {
    if (isInstanceNode(node)) return node
    const { connect: ends, ...data } = node.data ?? {}
    const connect = ends && remapConnectorEnds(ends, ids)
    return {
      ...node,
      data: { ...data, ...(connect && { connect }) },
      ...(node.objects && { objects: node.objects.map(relink) }),
    }
  }
  return relink(assign(root))
}

// 部品の中身を、ふつうの要素として扱えるよう要素IDを付け、線のつながりも要素IDに直す。
// 入れ子のインスタンスの中身は、元の部品のものなので触らない
export const assignIds = (
  objects: fabric.Object[],
  { keepNodeId = false }: { keepNodeId?: boolean } = {}
): void => {
  const ids = new Map<string, string>()
  const all: fabric.Object[] = []
  const visit = (obj: fabric.Object): void => {
    const { nodeId, ...data } = obj.data ?? {}
    const id = crypto.randomUUID()
    if (nodeId) ids.set(nodeId, id)
    obj.data = { ...data, id, ...(keepNodeId && nodeId && { nodeId }) }
    all.push(obj)
    if (!isInstance(obj)) childrenOf(obj).forEach(visit)
  }
  objects.forEach(visit)
  all.forEach((obj) => {
    const { connect: ends, ...data } = obj.data ?? {}
    if (!ends) return
    const connect = remapConnectorEnds(ends, ids)
    obj.data = { ...data, ...(connect && { connect }) }
  })
}

// インスタンスを、元の部品とつながりのない通常のグループにする
export const releaseInstance = (instance: fabric.Object): void => {
  const { id, nodeId, lockAspect } = instance.data ?? {}
  instance.data = {
    id,
    ...(nodeId && { nodeId }),
    ...(lockAspect !== undefined && { lockAspect }),
  }
  assignIds(childrenOf(instance))
}

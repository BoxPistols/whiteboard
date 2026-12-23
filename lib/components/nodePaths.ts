import type { fabric } from 'fabric'
import { childObjectsOf } from '../canvas/objectLists'
import type { SerializedObject } from '../editor/objectGraph'
import { remapConnectorEnds } from '../connectors/connectors'

// 部品の中の要素の指し方。入れ子のインスタンスの中は「インスタンスの nodeId/中の nodeId」という経路で表す
const PATH_SEPARATOR = '/'

type ObjectData = NonNullable<fabric.Object['data']>

export interface EditableNode {
  key: string
  node: SerializedObject
}

export const isInstance = (obj: fabric.Object | null | undefined): obj is fabric.Group =>
  obj?.data?.type === 'instance'

const isInstanceNode = (node: SerializedObject): boolean => node.data?.type === 'instance'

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
  for (const child of childObjectsOf(root)) {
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

// 入れ子のインスタンスの中を指すキーを、そのインスタンスと、その中でのキーに分ける。
// 入れ子の中でなければ null
export const splitNestedKey = (
  instance: fabric.Object,
  key: string
): { inner: fabric.Object; innerKey: string } | null => {
  const target = findNode(instance, key)
  const path = target && getNodeKey(instance, target)
  const [head, ...rest] = path?.split(PATH_SEPARATOR) ?? []
  const inner = rest.length > 0 && findNode(instance, head)
  return inner ? { inner, innerKey: rest.join(PATH_SEPARATOR) } : null
}

// 背景と本文が別の要素だった頃の、本文の方を指すキーか
export const isLegacyTextKey = (obj: fabric.Object, key: string): boolean => {
  const legacyNodeId = obj.data?.label?.legacyNodeId
  return !!legacyNodeId && key.split(PATH_SEPARATOR).pop() === legacyNodeId
}

// ほかの要素を ID で指している所（線のつながり・書き込みが載っている要素・フレームの中身）を、付け直した ID に合わせる
const remapReferences = (
  { connect: ends, markOf: carrierId, frame, ...data }: ObjectData,
  ids: Map<string, string>
): ObjectData => {
  const connect = ends && remapConnectorEnds(ends, ids)
  const markOf = carrierId && ids.get(carrierId)
  const members = frame?.members.flatMap((id) => ids.get(id) ?? [])
  return {
    ...data,
    ...(connect && { connect }),
    ...(markOf && { markOf }),
    ...(frame && members && { frame: { ...frame, members } }),
  }
}

// 要素IDを外し、版をまたいで対応付ける nodeId を付ける。ほかの要素を指す所も nodeId で表す。
// 既存の nodeId は保ち、上書きを引き継ぐ。入れ子のインスタンスの中身は、元の部品のものなので触らない
export const normalizeNodes = (root: SerializedObject): SerializedObject => {
  const used = new Set<string>()
  const ids = new Map<string, string>()
  const assign = (node: SerializedObject): SerializedObject => {
    const { id, ...data } = node.data ?? {}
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
    return {
      ...node,
      data: remapReferences(node.data ?? {}, ids),
      ...(node.objects && { objects: node.objects.map(relink) }),
    }
  }
  return relink(assign(root))
}

// 部品の中身を、ふつうの要素として扱えるよう要素IDを付け、ほかの要素を指す所も要素IDに直す。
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
    if (!isInstance(obj)) childObjectsOf(obj).forEach(visit)
  }
  objects.forEach(visit)
  all.forEach((obj) => {
    obj.data = remapReferences(obj.data ?? {}, ids)
  })
}

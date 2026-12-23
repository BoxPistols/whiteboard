import type { fabric } from 'fabric'
import { enliven, type SerializedObject } from '../editor/objectGraph'
import { isRecord } from '../editor/rawValue'
import { isEmbeddedImage, isSafeObject } from '../editor/safeObject'
import { mergeLegacyStickies } from '../label/legacySticky'
import type { ComponentContent, ComponentDefinition } from './componentTypes'
import { describeGroup, indexDefinitions, refreshInGroup } from './instance'
import { layoutGroup } from './instanceLayout'

type DefinitionIndex = ReturnType<typeof indexDefinitions>

// 同じ番号で中身の違う版ができないよう、時刻を使って必ず大きくなる番号にする（取り消してからの再編集など）
export const nextVersion = (current: number): number => Math.max(current + 1, Date.now())

const contentsOf = (definition: ComponentDefinition): ComponentContent[] => [
  definition,
  ...(definition.variants ?? []),
]

const someInstance = (
  node: SerializedObject,
  test: (data: NonNullable<SerializedObject['data']>) => boolean
): boolean =>
  (node.objects ?? []).some(
    (child) => (!!child.data?.componentId && test(child.data)) || someInstance(child, test)
  )

// 部品 id の中に（入れ子の先まで含めて）部品 targetId が使われているか。自分自身も含む
export const dependsOn = (
  components: ComponentDefinition[],
  id: string,
  targetId: string,
  seen: Set<string> = new Set()
): boolean => {
  if (id === targetId) return true
  if (seen.has(id)) return false
  seen.add(id)
  const definition = components.find((c) => c.id === id)
  if (!definition) return false
  return contentsOf(definition).some((content) =>
    someInstance(content.node, (data) =>
      dependsOn(components, data.componentId ?? '', targetId, seen)
    )
  )
}

const refreshContent = async <T extends ComponentContent>(
  content: T,
  index: DefinitionIndex
): Promise<T> => {
  const isOutdated = someInstance(content.node, ({ componentId = '', componentVersion }) => {
    const definition = index.get(componentId)
    return !!definition && definition.version !== componentVersion
  })
  if (!isOutdated) return content
  const [group] = await enliven([content.node])
  if (!(await refreshInGroup(group as fabric.Group, index))) return content
  layoutGroup(group)
  return { ...content, ...describeGroup(group as fabric.Group) }
}

const refreshDefinition = async (
  definition: ComponentDefinition,
  index: DefinitionIndex
): Promise<ComponentDefinition> => {
  const next = await refreshContent(definition, index)
  const { variants } = definition
  const nextVariants =
    variants && (await Promise.all(variants.map((v) => refreshContent(v, index))))
  const isSame = next === definition && !nextVariants?.some((v, i) => v !== variants?.[i])
  if (isSame) return definition
  return {
    ...next,
    version: nextVersion(definition.version),
    ...(nextVariants && { variants: nextVariants }),
  }
}

// 中に古い版の部品を含む定義を作り直す。さらに外側の部品にも伝わるよう、変化が無くなるまで続ける
export const refreshNestedDefinitions = async (
  components: ComponentDefinition[]
): Promise<ComponentDefinition[]> => {
  let current = components
  for (let round = 0; round < components.length; round += 1) {
    const index = indexDefinitions(current)
    const next = await Promise.all(current.map((c) => refreshDefinition(c, index)))
    if (next.every((c, i) => c === current[i])) break
    current = next
  }
  return current
}

const hasNode = (raw: unknown): raw is ComponentContent => {
  const node = isRecord(raw) ? raw.node : null
  return isSafeObject(node) && Array.isArray(node.objects)
}

const isDefinition = (raw: unknown): raw is ComponentDefinition => {
  if (!raw || typeof raw !== 'object') return false
  const d = raw as Partial<ComponentDefinition>
  return (
    typeof d.id === 'string' &&
    typeof d.name === 'string' &&
    typeof d.version === 'number' &&
    hasNode(raw)
  )
}

// 定義と、すべてのバリアントの中身を、それぞれ作り直す
export const mapContents = (
  definition: ComponentDefinition,
  change: (node: SerializedObject) => SerializedObject
): ComponentDefinition => ({
  ...definition,
  node: change(definition.node),
  ...(definition.variants && {
    variants: definition.variants.map((v) => ({ ...v, node: change(v.node) })),
  }),
})

const migrateContent = <T extends ComponentContent>(content: T): T => ({
  ...content,
  // 外部の画像は読みに行かせない。絵は、一覧を開いたときに描き直される
  thumbnail: isEmbeddedImage(content.thumbnail) ? content.thumbnail : '',
  node: { ...content.node, objects: mergeLegacyStickies(content.node.objects ?? []) },
})

// 一覧に加える。同じ部品は、版の新しい方を残す
export const mergeDefinitions = (
  current: ComponentDefinition[],
  incoming: ComponentDefinition[]
): ComponentDefinition[] => {
  const byId = new Map(current.map((c) => [c.id, c]))
  incoming.forEach((c) => {
    const existing = byId.get(c.id)
    if (!existing || existing.version < c.version) byId.set(c.id, c)
  })
  return [...byId.values()]
}

// 保存データや取り込んだファイルから、使える定義だけを現在の形式にして取り出す
export const readDefinitions = (raw: unknown): ComponentDefinition[] => {
  if (!Array.isArray(raw)) return []
  return raw.filter(isDefinition).map((definition) => {
    const variants = Array.isArray(definition.variants)
      ? definition.variants.filter((v) => hasNode(v) && !!v.id).map(migrateContent)
      : undefined
    const { variants: _variants, ...rest } = migrateContent(definition)
    return { ...rest, ...(variants?.length && { variants }) }
  })
}

import type { fabric } from 'fabric'
import type { Layer } from '@/types'
import { EDITOR_LABELS } from '../editor/labels'
import { walkObjects } from '../geometry/resize'
import type { Page } from '../storeHelpers'
import type { ComponentDefinition } from './componentTypes'

type ObjectData = fabric.Object['data']
// 要素IDから、その要素の元の部品のIDを引く表
type InstanceIndex = Map<string, string>

export interface ComponentRename {
  id: string
  from: string
  to: string
}

// レイヤーの名前が、部品の名前から付いたものか（以前の版では、複製すると「のコピー」が付いた）。
// これ以外は利用者が付けた名前なので、部品の名前を変えても、そのまま残す
export const isNamedAfter = (layerName: string, componentName: string): boolean =>
  layerName.startsWith(componentName) &&
  layerName.slice(componentName.length).split(EDITOR_LABELS.copySuffix).join('') === ''

export const componentNameOf = (
  data: ObjectData,
  components: ComponentDefinition[]
): string | undefined => components.find((c) => c.id === data?.componentId)?.name

export const findRenames = (
  before: ComponentDefinition[],
  after: ComponentDefinition[]
): ComponentRename[] =>
  after.flatMap(({ id, name }) => {
    const from = before.find((c) => c.id === id)?.name
    return from !== undefined && from !== name ? [{ id, from, to: name }] : []
  })

const addInstance = (index: InstanceIndex, data: ObjectData): void => {
  if (data?.id && data.componentId) index.set(data.id, data.componentId)
}

const renameLayers = (
  layers: Layer[],
  renames: ComponentRename[],
  readIndex: () => InstanceIndex
): Layer[] => {
  // 要素の一覧を作るのは重いため、当てはまる名前があるときだけにする
  if (!layers.some((l) => renames.some(({ from }) => isNamedAfter(l.name, from)))) return layers
  const index = readIndex()
  const next = layers.map((layer) => {
    const rename = renames.find(
      ({ id, from }) => index.get(layer.objectId) === id && isNamedAfter(layer.name, from)
    )
    return rename ? { ...layer, name: rename.to } : layer
  })
  return next.some((layer, i) => layer !== layers[i]) ? next : layers
}

export const renameLayersOnCanvas = (
  canvas: fabric.StaticCanvas,
  layers: Layer[],
  renames: ComponentRename[]
): Layer[] =>
  renameLayers(layers, renames, () => {
    const index: InstanceIndex = new Map()
    canvas.getObjects().forEach((root) => walkObjects(root, ({ data }) => addInstance(index, data)))
    return index
  })

interface SavedNode {
  data?: ObjectData
  objects?: SavedNode[]
}

// 開いていないページのレイヤーの名前を変える。変わらないときは同じものを返す
export const renameLayersInPage = (page: Page, renames: ComponentRename[]): Page => {
  const layers = renameLayers(page.layers ?? [], renames, () => {
    const index: InstanceIndex = new Map()
    const visit = ({ data, objects }: SavedNode): void => {
      addInstance(index, data)
      objects?.forEach(visit)
    }
    try {
      visit(JSON.parse(page.canvasData ?? '{}') as SavedNode)
    } catch {
      // 読み取れないページは、開くときに知らせる。ここでは名前をそのままにする
    }
    return index
  })
  return layers === (page.layers ?? layers) ? page : { ...page, layers }
}

import type { StateCreator } from 'zustand'
import type { fabric } from 'fabric'
import type { CanvasStore } from '../store'
import type {
  ComponentContent,
  ComponentDefinition,
  ComponentEditSession,
} from '../components/componentTypes'
import { captureNodes } from '../components/captureNodes'
import { COMPONENT_EDIT_STORAGE_KEY, COMPONENT_LABELS } from '../components/componentConstants'
import { editScopeOf } from '../components/editScope'
import {
  buildContent,
  buildInstance,
  readPlacement,
  rebuildInstance,
  resolveVariant,
} from '../components/instance'
import { indexObjects, parentGroupOf, refitAncestors } from '../groups/containers'
import {
  dependsOn,
  mergeDefinitions,
  nextVersion,
  refreshNestedDefinitions,
} from '../components/library'
import { assignIds, isInstance } from '../components/nodePaths'
import { releaseInstance } from '../components/releaseInstance'
import { restoreNodes } from '../components/restoreNodes'
import { getSameInstances } from '../components/selectedInstances'
import { getViewCenter } from '../canvas/viewport'
import { readJson, removeItem, writeJson } from '../dom/safeStorage'
import { selectObjects, takeSelectedRoots } from '../editor/objectGraph'
import { getSceneCenter } from '../geometry/absolute'
import { walkObjects } from '../geometry/resize'
import { toStableText } from '../sync/hash'
import { getActiveTarget } from '../text/editingOwner'
import {
  applyCurrentStyles,
  commitComponents,
  isStillOnBoard,
  placementAt,
  rebuildSelected,
  removeObjects,
  swapForInstance,
} from './componentHelpers'

interface StartOptions {
  // いまの見た目を写して、新しいバリアントとして編集する
  isNewVariant?: boolean
}

// 編集を終えるとき（やめるときも含む）に、広げた中身の代わりに置くもの
interface ClosingEdit {
  edited: fabric.Object[]
  definition: ComponentDefinition
  variantId: string | undefined
  // 編集で変わった部品の定義
  changed?: ComponentDefinition[]
}

// 部品の中身の編集と、バリアント（同じ部品の別の見た目）を扱うスライス。
export interface ComponentEditSlice {
  componentEdit: ComponentEditSession | null
  // 編集を始める・終える・やめる処理の途中か。途中でもう一度呼んでも、何も起きない
  isComponentEditBusy: boolean
  startComponentEdit: (componentId?: string, options?: StartOptions) => Promise<void>
  finishComponentEdit: () => Promise<void>
  cancelComponentEdit: () => Promise<void>
  // ボードを読み直した後に、途中だった編集を続ける。もう続けられなければ終える
  restoreComponentEdit: () => void
  // 履歴をたどるとき、編集中かどうかをその時点へ戻す
  restoreEditSession: (session: ComponentEditSession | null) => void
  // 選択中のインスタンスの見た目を切り替える（未指定は最初の見た目）
  setInstanceVariant: (variantId?: string) => Promise<void>
  renameVariant: (componentId: string, variantId: string, name: string) => void
  removeVariant: (componentId: string, variantId: string) => Promise<void>
}

const nextVariantName = ({ variants = [] }: ComponentDefinition): string => {
  const names = new Set(variants.map((v) => v.name))
  let n = variants.length + 2
  while (names.has(`${COMPONENT_LABELS.variant} ${n}`)) n += 1
  return `${COMPONENT_LABELS.variant} ${n}`
}

// 編集した中身を、最初の見た目か対象のバリアントに反映する
const applyContent = (
  definition: ComponentDefinition,
  { variantId, newVariantName }: ComponentEditSession,
  content: ComponentContent
): ComponentDefinition => {
  const version = nextVersion(definition.version)
  if (!variantId) return { ...definition, ...content, version }
  const { variants = [] } = definition
  return {
    ...definition,
    version,
    variants: newVariantName
      ? [...variants, { id: variantId, name: newVariantName, ...content }]
      : variants.map((v) => (v.id === variantId ? { ...v, ...content } : v)),
  }
}

const readSavedSession = () => readJson(COMPONENT_EDIT_STORAGE_KEY) as ComponentEditSession | null

export const createComponentEditSlice: StateCreator<CanvasStore, [], [], ComponentEditSlice> = (
  set,
  get
) => {
  // 編集中に再読み込みしても続きから再開できるよう、編集状態を控えておく
  const setEditSession = (componentEdit: ComponentEditSession | null) => {
    set({ componentEdit })
    if (componentEdit) writeJson(COMPONENT_EDIT_STORAGE_KEY, componentEdit)
    else removeItem(COMPONENT_EDIT_STORAGE_KEY)
  }

  // 展開した中身と、編集中に描き足したものを集める
  const collectEdited = (canvas: fabric.Canvas, session: ComponentEditSession) =>
    canvas.getObjects().filter(editScopeOf(session))

  const applyVariant = async (
    canvas: fabric.Canvas,
    definition: ComponentDefinition,
    variantId: string | undefined,
    ids: string[] = []
  ) => {
    const index = indexObjects(canvas)
    for (const id of ids) {
      const instance = index.get(id)
      if (!instance || instance.data?.componentId !== definition.id) continue
      if (instance.data.variantId === variantId) continue
      await rebuildInstance(instance, definition, { variantId })
      refitAncestors(parentGroupOf(instance))
    }
    applyCurrentStyles(get, canvas)
  }

  // 展開していた要素を片付けて元の場所にインスタンスを置き、編集全体を1回分の取り消しにまとめる
  const closeSession = async (
    session: ComponentEditSession,
    { edited, definition, variantId, changed = [] }: ClosingEdit
  ) => {
    const canvas = get().fabricCanvas
    if (!canvas) return
    const instance = session.isTemporary
      ? null
      : await buildInstance(definition, { ...session.instance, variantId })
    // 途中で取り消されたら、取り消した所から編集を続ける
    if (!isStillOnBoard(get, edited)) return
    // 待つ間に別のタブから届いた変更を消さないよう、変わったものだけを加える
    if (changed.length > 0) commitComponents(set, mergeDefinitions(get().components, changed))
    if (instance) {
      swapForInstance(get, set, edited, instance, {
        name: session.layerName,
        parentId: session.layerParentId,
        index: session.index,
      })
    } else {
      canvas.discardActiveObject()
      removeObjects(set, canvas, edited)
    }
    setEditSession(null)
    await get().syncCanvasInstances()
    // 新しい見た目は、選んでいた同じ部品のすべてに当てる
    if (session.newVariantName && variantId === session.variantId) {
      await applyVariant(canvas, definition, variantId, session.selectedIds)
    }
    // まとめて選んで始めた編集なら、続けて操作できるよう、選んでいたものを選び直す
    const { selectedIds } = session
    if (selectedIds) {
      const isSelected = (o: fabric.Object) => selectedIds.includes(o.data?.id ?? '')
      selectObjects(canvas, canvas.getObjects().filter(isSelected))
    }
    get().dropRecentHistory((snapshot) => snapshot.componentEdit !== null)
    get().saveHistory()
  }

  // 中身の作り直しを待つ間に続けて押されると、部品が2つに重なるため、終わるまで次を受け付けない
  const runAlone = async (task: () => Promise<void>) => {
    if (get().isComponentEditBusy) return
    set({ isComponentEditBusy: true })
    try {
      await task()
    } finally {
      set({ isComponentEditBusy: false })
    }
  }

  const start = async (componentId?: string, { isNewVariant = false }: StartOptions = {}) => {
    get().commitEdits()
    const { fabricCanvas: canvas, components, currentPageId } = get()
    if (!canvas || get().componentEdit) return
    const [selected] = getSameInstances(getActiveTarget(canvas))
    const id = componentId ?? selected?.data?.componentId
    const definition = components.find((c) => c.id === id)
    if (!definition) return
    // 同じ部品をいくつか選んでいるときは、いちばん手前の1つを編集する
    const instances = selected?.data?.componentId === id ? takeSelectedRoots(canvas) : []
    const own = instances[instances.length - 1]
    // グループの中にあるものや、一覧から選んだだけのものは、手前に一時的な写しを広げて編集する
    const target = get().openGroupIds.length === 0 ? own : undefined
    const sourceId = own?.data?.variantId
    const center = own ? getSceneCenter(own) : getViewCenter(canvas)
    const placement = target
      ? readPlacement(target)
      : placementAt(resolveVariant(definition, sourceId), center, sourceId)
    // 上書き・回転・リサイズの無い素の状態で展開し、元コンポーネントそのものを編集させる
    const base = await buildInstance(definition, {
      ...placement,
      angle: 0,
      opacity: 1,
      flipX: false,
      flipY: false,
      overrides: undefined,
      size: undefined,
      styleScale: undefined,
    })
    if (get().fabricCanvas !== canvas || get().currentPageId !== currentPageId) return
    get().exitAllGroups()
    const index = target ? canvas.getObjects().indexOf(target) : canvas.getObjects().length
    if (index < 0) return
    const layer = target && get().layers.find((l) => l.objectId === placement.id)

    const items = [...(base as fabric.Group).getObjects()]
    ;(base as fabric.Group).destroy()
    items.forEach((item) => delete item.group)
    assignIds(items, { keepNodeId: true })
    canvas.discardActiveObject()
    if (target) removeObjects(set, canvas, [target])
    const baselineIds = canvas.getObjects().flatMap((o) => o.data?.id ?? [])
    const { layers } = get()
    const restored = restoreNodes(items, { layers, components })
    items.forEach((item, i) => canvas.insertAt(item, index + i, false))
    set({ layers: [...restored, ...layers] })
    setEditSession({
      componentId: definition.id,
      pageId: currentPageId,
      baselineIds,
      index,
      instance: placement,
      layerName: layer?.name ?? definition.name,
      layerParentId: layer?.parentId,
      variantId: isNewVariant ? crypto.randomUUID() : placement.variantId,
      ...(isNewVariant && { newVariantName: nextVariantName(definition) }),
      ...(!target && { isTemporary: true }),
      ...((target ? instances.length > 1 : isNewVariant) && {
        selectedIds: instances.flatMap((o) => o.data?.id ?? []),
      }),
    })
    get().syncLayerOrder()
    applyCurrentStyles(get, canvas)
    canvas.requestRenderAll()
    get().saveHistory()
  }

  const finish = async () => {
    get().commitEdits()
    const { fabricCanvas: canvas, componentEdit: session, components } = get()
    if (!canvas || !session) return
    get().exitAllGroups()
    canvas.discardActiveObject()
    const definition = components.find((c) => c.id === session.componentId)
    const edited = collectEdited(canvas, session)
    if (!definition || edited.length === 0) {
      await cancel()
      return
    }
    // 編集中の部品（を含む部品）が中に貼り付けられていたら、入れ子が終わらなくなるため切り離す
    edited.forEach((root) =>
      walkObjects(root, (o) => {
        const { componentId } = o.data ?? {}
        if (isInstance(o) && componentId && dependsOn(components, componentId, definition.id)) {
          releaseInstance(o)
        }
      })
    )
    const content = await buildContent(captureNodes(edited, get()))
    // 何も変えていなければ版を上げない。上げると、ほかの端末で直した分より新しいものとして扱われる
    const { node } = resolveVariant(definition, session.variantId)
    if (!session.newVariantName && toStableText(content.node) === toStableText(node)) {
      await closeSession(session, { edited, definition, variantId: session.variantId })
      return
    }
    const updated = applyContent(definition, session, content)
    const { components: current } = get()
    const next = await refreshNestedDefinitions(mergeDefinitions(current, [updated]))
    await closeSession(session, {
      edited,
      definition: next.find((c) => c.id === updated.id) ?? updated,
      variantId: session.variantId,
      changed: next.filter((c) => !current.includes(c)),
    })
  }

  const cancel = async () => {
    get().commitEdits()
    const { fabricCanvas: canvas, componentEdit: session, components } = get()
    if (!canvas || !session) return
    get().exitAllGroups()
    const definition = components.find((c) => c.id === session.componentId)
    if (!definition) {
      // 元の部品が失われているときは、展開した要素をそのまま残す
      setEditSession(null)
      get().saveHistory()
      return
    }
    const edited = collectEdited(canvas, session)
    await closeSession(session, { edited, definition, variantId: session.instance.variantId })
  }

  return {
    componentEdit: null,
    isComponentEditBusy: false,
    startComponentEdit: (componentId, options) => runAlone(() => start(componentId, options)),
    finishComponentEdit: () => runAlone(finish),
    cancelComponentEdit: () => runAlone(cancel),
    restoreComponentEdit: () => {
      const { fabricCanvas: canvas, components, currentPageId, componentEdit } = get()
      const session = componentEdit ?? readSavedSession()
      // ほかのページで中断した編集は、そのページを開くまで控えておく
      if (!canvas || !session || (!componentEdit && session.pageId !== currentPageId)) return
      const isStillEditing =
        session.pageId === currentPageId &&
        Array.isArray(session.baselineIds) &&
        components.some((c) => c.id === session.componentId) &&
        // 一時的に広げた写しは、別のタブで編集を終えると、跡を残さずに無くなる
        (!session.isTemporary || collectEdited(canvas, session).length > 0) &&
        !canvas.getObjects().some((o) => o.data?.id === session.instance?.id)
      setEditSession(isStillEditing ? session : null)
    },
    restoreEditSession: (session) => {
      if (get().componentEdit !== session) setEditSession(session)
    },
    setInstanceVariant: (variantId) =>
      rebuildSelected(get, { variantId }, (instance) => instance.data?.variantId !== variantId),
    renameVariant: (componentId, variantId, name) => {
      commitComponents(
        set,
        get().components.map((c) =>
          c.id === componentId
            ? { ...c, variants: c.variants?.map((v) => (v.id === variantId ? { ...v, name } : v)) }
            : c
        )
      )
      get().scheduleHistory()
    },
    removeVariant: async (componentId, variantId) => {
      const { componentEdit, components } = get()
      if (componentEdit?.componentId === componentId) return
      const next = components.map((c) =>
        c.id === componentId
          ? {
              ...c,
              version: nextVersion(c.version),
              variants: c.variants?.filter((v) => v.id !== variantId),
            }
          : c
      )
      commitComponents(set, await refreshNestedDefinitions(next))
      // 消したバリアントを使っていたインスタンスは、最初の見た目に戻る
      await get().syncCanvasInstances()
      get().saveHistory()
    },
  }
}

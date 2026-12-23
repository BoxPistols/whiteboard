import type { StateCreator } from 'zustand'
import type { fabric } from 'fabric'
import type { CanvasStore } from '../store'
import type {
  ComponentContent,
  ComponentDefinition,
  ComponentEditSession,
} from '../components/componentTypes'
import { COMPONENT_EDIT_STORAGE_KEY, COMPONENT_LABELS } from '../components/componentConstants'
import {
  buildContent,
  buildInstance,
  readPlacement,
  replaceInstance,
  resolveVariant,
} from '../components/instance'
import { dependsOn, nextVersion, refreshNestedDefinitions } from '../components/library'
import { assignIds, isInstance, releaseInstance } from '../components/nodePaths'
import { getViewCenter } from '../canvas/viewport'
import { createLayersFor } from '../editor/layerFactory'
import { serializeObject } from '../editor/objectGraph'
import { getSceneCenter } from '../geometry/absolute'
import { walkObjects } from '../geometry/resize'
import { getActiveTarget } from '../text/editingOwner'
import {
  applyCurrentStyles,
  commitComponents,
  placementAt,
  removeObjects,
  swapForInstance,
} from './componentHelpers'

interface StartOptions {
  // いまの見た目を写して、新しいバリアントとして編集する
  isNewVariant?: boolean
}

// 部品の中身の編集と、バリアント（同じ部品の別の見た目）を扱うスライス。
export interface ComponentEditSlice {
  componentEdit: ComponentEditSession | null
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

const readSavedSession = (): ComponentEditSession | null => {
  try {
    const saved = localStorage.getItem(COMPONENT_EDIT_STORAGE_KEY)
    return saved ? (JSON.parse(saved) as ComponentEditSession) : null
  } catch (e) {
    console.warn('Failed to read component edit session:', e)
    return null
  }
}

export const createComponentEditSlice: StateCreator<CanvasStore, [], [], ComponentEditSlice> = (
  set,
  get
) => {
  // 編集中に再読み込みしても続きから再開できるよう、編集状態を控えておく
  const setEditSession = (componentEdit: ComponentEditSession | null) => {
    set({ componentEdit })
    try {
      if (componentEdit) {
        localStorage.setItem(COMPONENT_EDIT_STORAGE_KEY, JSON.stringify(componentEdit))
      } else {
        localStorage.removeItem(COMPONENT_EDIT_STORAGE_KEY)
      }
    } catch (e) {
      console.warn('Failed to save component edit session:', e)
    }
  }

  // 編集開始時に無かった要素（展開した中身と、編集中に描き足したもの）を集める
  const collectEdited = (canvas: fabric.Canvas, session: ComponentEditSession) => {
    const baseline = new Set(session.baselineIds)
    return canvas.getObjects().filter((o) => !o.data?.id || !baseline.has(o.data.id))
  }

  // 展開していた要素を片付けて元の場所にインスタンスを置き、編集全体を1回分の取り消しにまとめる
  const closeSession = async (
    session: ComponentEditSession,
    edited: fabric.Object[],
    definition: ComponentDefinition,
    variantId: string | undefined
  ) => {
    const canvas = get().fabricCanvas
    if (!canvas) return
    if (session.isTemporary) {
      canvas.discardActiveObject()
      removeObjects(set, canvas, edited)
    } else {
      const instance = await buildInstance(definition, { ...session.instance, variantId })
      swapForInstance(get, set, edited, instance, {
        name: session.layerName,
        parentId: session.layerParentId,
        index: session.index,
      })
    }
    setEditSession(null)
    await get().syncCanvasInstances()
    get().dropRecentHistory((snapshot) => snapshot.componentEdit !== null)
    get().saveHistory()
  }

  return {
    componentEdit: null,
    startComponentEdit: async (componentId, { isNewVariant = false } = {}) => {
      get().commitEdits()
      const { fabricCanvas: canvas, components, currentPageId } = get()
      if (!canvas || get().componentEdit) return
      const active = getActiveTarget(canvas)
      const id = componentId ?? active?.data?.componentId
      const definition = components.find((c) => c.id === id)
      if (!definition) return
      const own = isInstance(active) && active.data?.componentId === id ? active : null
      // グループの中にあるものや、一覧から選んだだけのものは、手前に一時的な写しを広げて編集する
      const target = own && get().openGroupIds.length === 0 ? own : null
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
      items.forEach((item, i) => canvas.insertAt(item, index + i, false))
      items.forEach((item) =>
        set((s) => ({ layers: [...createLayersFor(item, { existing: s.layers }), ...s.layers] }))
      )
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
      })
      get().syncLayerOrder()
      applyCurrentStyles(get, canvas)
      canvas.requestRenderAll()
      get().saveHistory()
    },
    finishComponentEdit: async () => {
      get().commitEdits()
      const { fabricCanvas: canvas, componentEdit: session, components } = get()
      if (!canvas || !session) return
      get().exitAllGroups()
      canvas.discardActiveObject()
      const definition = components.find((c) => c.id === session.componentId)
      const edited = collectEdited(canvas, session)
      if (!definition || edited.length === 0) {
        await get().cancelComponentEdit()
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
      const content = await buildContent(edited.map(serializeObject))
      const updated = applyContent(definition, session, content)
      const next = await refreshNestedDefinitions(
        get().components.map((c) => (c.id === updated.id ? updated : c))
      )
      commitComponents(set, next)
      const latest = next.find((c) => c.id === updated.id) ?? updated
      await closeSession(session, edited, latest, session.variantId)
    },
    cancelComponentEdit: async () => {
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
      await closeSession(session, edited, definition, session.instance.variantId)
    },
    restoreComponentEdit: () => {
      const { fabricCanvas: canvas, components, currentPageId, componentEdit } = get()
      const session = componentEdit ?? readSavedSession()
      // ほかのページで中断した編集は、そのページを開くまで控えておく
      if (!canvas || !session || (!componentEdit && session.pageId !== currentPageId)) return
      const isStillEditing =
        session.pageId === currentPageId &&
        Array.isArray(session.baselineIds) &&
        components.some((c) => c.id === session.componentId) &&
        !canvas.getObjects().some((o) => o.data?.id === session.instance?.id)
      setEditSession(isStillEditing ? session : null)
    },
    restoreEditSession: (session) => {
      if (get().componentEdit !== session) setEditSession(session)
    },
    setInstanceVariant: async (variantId) => {
      get().commitEdits()
      const canvas = get().fabricCanvas
      const active = getActiveTarget(canvas)
      if (!canvas || !isInstance(active)) return
      const definition = get().components.find((c) => c.id === active.data?.componentId)
      if (!definition || active.data?.variantId === variantId) return
      const next = await replaceInstance(canvas, active, definition, {
        ...readPlacement(active),
        variantId,
      })
      applyCurrentStyles(get, canvas)
      canvas.requestRenderAll()
      if (next) canvas.fire('object:modified', { target: next })
    },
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

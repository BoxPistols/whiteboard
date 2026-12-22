import type { StateCreator } from 'zustand'
import type { fabric } from 'fabric'
import type { CanvasStore } from '../store'
import type {
  ComponentDefinition,
  ComponentEditSession,
  InstancePlacement,
  NodeOverride,
} from '../components/componentTypes'
import {
  COMPONENTS_STORAGE_KEY,
  COMPONENT_EDIT_STORAGE_KEY,
  COMPONENT_LABELS,
} from '../components/componentConstants'
import {
  applyOverrides,
  buildDefinition,
  buildInstance,
  isInstance,
  readPlacement,
  replaceInstance,
  syncInstances,
} from '../components/instance'
import { selectObjects, serializeObject, takeSelectedRoots } from '../editor/objectGraph'
import { renewStickyIds } from '../editor/sticky'
import { createLayersFor } from '../editor/layerFactory'
import { isAspectLocked } from '../editor/objectProps'
import { applyThemeColors } from '../editor/themeColors'
import { resolveTokensOnCanvas } from '../tokens/tokenResolver'
import { getObjectSize, walkObjects } from '../geometry/resize'
import { loadLibraryRecord, saveLibraryRecord } from '../storage'

// 再利用部品（コンポーネント）の登録・配置・更新を扱うスライス。
// 定義はボード全体で共有し、ページをまたいで配置・一括更新できる。
export interface ComponentsSlice {
  components: ComponentDefinition[]
  componentEdit: ComponentEditSession | null
  loadSavedComponents: () => Promise<void>
  mergeComponents: (definitions: unknown) => Promise<void>
  createComponentFromSelection: () => Promise<void>
  insertInstance: (componentId: string, at?: { x: number; y: number }) => Promise<void>
  renameComponent: (id: string, name: string) => void
  removeComponent: (id: string) => void
  startComponentEdit: (componentId?: string) => Promise<void>
  finishComponentEdit: () => Promise<void>
  cancelComponentEdit: () => Promise<void>
  // 再読み込みで中断した編集を再開する
  restoreComponentEdit: () => void
  // インスタンスを、元コンポーネントとつながりのない通常のグループにする
  detachInstance: () => void
  setInstanceOverride: (nodeId: string, patch: NodeOverride) => void
  resetInstanceOverrides: () => Promise<void>
  // 古い版のインスタンスを更新する（ページ読込・Undo 後に呼ぶ）
  syncCanvasInstances: () => Promise<void>
}

const isDefinition = (raw: unknown): raw is ComponentDefinition => {
  if (!raw || typeof raw !== 'object') return false
  const d = raw as Partial<ComponentDefinition>
  return (
    typeof d.id === 'string' &&
    typeof d.name === 'string' &&
    typeof d.version === 'number' &&
    !!d.node &&
    Array.isArray(d.node.objects)
  )
}

const nextComponentName = (components: ComponentDefinition[]): string => {
  const names = new Set(components.map((c) => c.name))
  let n = components.length + 1
  while (names.has(`${COMPONENT_LABELS.defaultName} ${n}`)) n += 1
  return `${COMPONENT_LABELS.defaultName} ${n}`
}

export const createComponentsSlice: StateCreator<CanvasStore, [], [], ComponentsSlice> = (
  set,
  get
) => {
  const commit = (components: ComponentDefinition[]) => {
    set({ components })
    saveLibraryRecord(COMPONENTS_STORAGE_KEY, components).catch((e) => {
      console.error('Failed to save components:', e)
    })
  }

  const resolveTokens = (canvas: fabric.Canvas) => {
    const { tokensData, theme } = get()
    applyThemeColors(canvas, theme)
    resolveTokensOnCanvas(canvas, tokensData, theme, theme)
  }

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

  const removeLayersOf = (objects: fabric.Object[]) => {
    const ids = new Set(objects.flatMap((o) => o.data?.id ?? []))
    const { layers } = get()
    const removed = new Set(layers.filter((l) => ids.has(l.objectId)).map((l) => l.id))
    let size = -1
    while (size !== removed.size) {
      size = removed.size
      layers.forEach((l) => l.parentId && removed.has(l.parentId) && removed.add(l.id))
    }
    set({ layers: layers.filter((l) => !removed.has(l.id)) })
  }

  // 要素の集まりを 1 つのインスタンスへ置き換える
  const swapForInstance = (
    canvas: fabric.Canvas,
    objects: fabric.Object[],
    instance: fabric.Object,
    layer: { name: string; parentId?: string | null }
  ) => {
    const index = objects.length
      ? canvas.getObjects().indexOf(objects[objects.length - 1]) - objects.length + 1
      : canvas.getObjects().length
    canvas.discardActiveObject()
    removeLayersOf(objects)
    canvas.remove(...objects)
    canvas.insertAt(instance, Math.max(0, index), false)
    set((s) => ({ layers: [...createLayersFor(instance, layer), ...s.layers] }))
    get().syncLayerOrder()
    resolveTokens(canvas)
    selectObjects(canvas, [instance])
  }

  // 編集開始時に無かった要素（展開した中身と、編集中に描き足したもの）を集める
  const collectEdited = (canvas: fabric.Canvas, session: ComponentEditSession) => {
    const baseline = new Set(session.baselineIds)
    return canvas.getObjects().filter((o) => !o.data?.id || !baseline.has(o.data.id))
  }

  return {
    components: [],
    componentEdit: null,
    loadSavedComponents: async () => {
      const saved = await loadLibraryRecord(COMPONENTS_STORAGE_KEY)
      if (!Array.isArray(saved)) return
      const loaded = saved.filter(isDefinition)
      // 読込中に登録されたものを消さない
      const current = new Set(get().components.map((c) => c.id))
      set((s) => ({ components: [...s.components, ...loaded.filter((c) => !current.has(c.id))] }))
    },
    mergeComponents: async (definitions) => {
      if (!Array.isArray(definitions)) return
      const incoming = definitions.filter(isDefinition)
      if (incoming.length === 0) return
      const byId = new Map(get().components.map((c) => [c.id, c]))
      incoming.forEach((c) => {
        const existing = byId.get(c.id)
        // 手元の方が新しい場合は、古いファイルで巻き戻さない
        if (!existing || existing.version < c.version) byId.set(c.id, c)
      })
      const components = [...byId.values()]
      set({ components })
      await saveLibraryRecord(COMPONENTS_STORAGE_KEY, components)
    },
    createComponentFromSelection: async () => {
      const { fabricCanvas: canvas, layers, components, currentPageId, componentEdit } = get()
      if (!canvas || componentEdit) return
      const roots = takeSelectedRoots(canvas)
      if (roots.length === 0) return
      // 配置済みインスタンスをそのまま再登録しても意味がないため、選択だけ戻す
      if (roots.length === 1 && isInstance(roots[0])) {
        selectObjects(canvas, roots)
        return
      }
      const only = roots.length === 1 ? roots[0] : null
      const rootLayer = layers.find((l) => l.objectId === (only ?? roots[0]).data?.id)
      const box = only
        ? readPlacement(only)
        : {
            ...readPlacement(roots[0]),
            left: Math.min(...roots.map((o) => o.getBoundingRect(true, true).left)),
            top: Math.min(...roots.map((o) => o.getBoundingRect(true, true).top)),
            angle: 0,
            opacity: 1,
            flipX: false,
            flipY: false,
          }
      const isGroup = only?.type === 'group'
      const definition = await buildDefinition(roots.map(serializeObject), {
        id: crypto.randomUUID(),
        name: isGroup && rootLayer ? rootLayer.name : nextComponentName(components),
        version: 1,
        lockAspect: only ? isAspectLocked(only) : false,
      })
      // 単体図形の回転・不透明度は中身側に残るため、配置側では打ち消す
      const placement: InstancePlacement = {
        ...box,
        ...(only &&
          !isGroup && {
            left: only.getBoundingRect(true, true).left,
            top: only.getBoundingRect(true, true).top,
            angle: 0,
            opacity: 1,
            flipX: false,
            flipY: false,
          }),
        id: crypto.randomUUID(),
      }
      const instance = await buildInstance(definition, placement)
      if (get().fabricCanvas !== canvas || get().currentPageId !== currentPageId) return
      commit([...get().components, definition])
      swapForInstance(canvas, roots, instance, {
        name: definition.name,
        parentId: rootLayer?.parentId,
      })
      get().saveHistory()
    },
    insertInstance: async (componentId, at) => {
      const { fabricCanvas: canvas, components, currentPageId, componentEdit } = get()
      const definition = components.find((c) => c.id === componentId)
      // 自分自身の編集中に自分を配置すると入れ子になるため止める
      if (!canvas || !definition || componentEdit?.componentId === componentId) return
      const vpt = canvas.viewportTransform ?? [1, 0, 0, 1, 0, 0]
      const center = at ?? {
        x: (canvas.getWidth() / 2 - vpt[4]) / vpt[0],
        y: (canvas.getHeight() / 2 - vpt[5]) / vpt[3],
      }
      const instance = await buildInstance(definition, {
        id: crypto.randomUUID(),
        left: center.x - definition.width / 2,
        top: center.y - definition.height / 2,
        angle: 0,
        opacity: 1,
        flipX: false,
        flipY: false,
      })
      if (get().fabricCanvas !== canvas || get().currentPageId !== currentPageId) return
      swapForInstance(canvas, [], instance, { name: definition.name })
      get().saveHistory()
    },
    renameComponent: (id, name) =>
      commit(get().components.map((c) => (c.id === id ? { ...c, name } : c))),
    removeComponent: (id) => {
      if (get().componentEdit?.componentId === id) return
      commit(get().components.filter((c) => c.id !== id))
    },
    startComponentEdit: async (componentId) => {
      const { fabricCanvas: canvas } = get()
      if (!canvas || get().componentEdit) return
      let active = canvas.getActiveObject()
      const id = componentId ?? active?.data?.componentId
      const definition = get().components.find((c) => c.id === id)
      if (!definition) return
      if (!isInstance(active) || active.data?.componentId !== id) {
        await get().insertInstance(definition.id)
        active = canvas.getActiveObject()
        if (!isInstance(active)) return
      }
      const instance = active as fabric.Object
      const placement = readPlacement(instance)
      const layer = get().layers.find((l) => l.objectId === placement.id)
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
      const index = canvas.getObjects().indexOf(instance)
      if (index < 0) return
      const items = [...(base as fabric.Group).getObjects()]
      renewStickyIds(items)
      ;(base as fabric.Group).destroy()
      canvas.discardActiveObject()
      removeLayersOf([instance])
      canvas.remove(instance)
      const baselineIds = canvas.getObjects().flatMap((o) => o.data?.id ?? [])
      const created = items.flatMap((item) => {
        item.data = { ...item.data, id: crypto.randomUUID() }
        return createLayersFor(item)
      })
      items.forEach((item, i) => canvas.insertAt(item, index + i, false))
      set((s) => ({
        layers: [...created, ...s.layers],
      }))
      setEditSession({
        componentId: definition.id,
        pageId: get().currentPageId,
        baselineIds,
        instance: placement,
        layerName: layer?.name ?? definition.name,
        layerParentId: layer?.parentId,
      })
      get().syncLayerOrder()
      resolveTokens(canvas)
      canvas.requestRenderAll()
      get().saveHistory()
    },
    finishComponentEdit: async () => {
      const { fabricCanvas: canvas, componentEdit: session, components } = get()
      if (!canvas || !session) return
      const definition = components.find((c) => c.id === session.componentId)
      const exists = canvas.getObjects().some((o) => o.data?.id === session.instance.id)
      // Undo で編集開始前まで戻っている場合は、反映する変更がない
      if (!definition || exists) {
        setEditSession(null)
        return
      }
      canvas.discardActiveObject()
      const edited = collectEdited(canvas, session)
      if (edited.length === 0) {
        await get().cancelComponentEdit()
        return
      }
      const updated = await buildDefinition(edited.map(serializeObject), {
        id: definition.id,
        name: definition.name,
        version: definition.version + 1,
        lockAspect: definition.lockAspect,
      })
      const instance = await buildInstance(updated, session.instance)
      commit(get().components.map((c) => (c.id === updated.id ? updated : c)))
      swapForInstance(canvas, edited, instance, {
        name: session.layerName,
        parentId: session.layerParentId,
      })
      setEditSession(null)
      await get().syncCanvasInstances()
      get().saveHistory()
    },
    cancelComponentEdit: async () => {
      const { fabricCanvas: canvas, componentEdit: session, components } = get()
      if (!canvas || !session) return
      const definition = components.find((c) => c.id === session.componentId)
      const exists = canvas.getObjects().some((o) => o.data?.id === session.instance.id)
      if (definition && !exists) {
        canvas.discardActiveObject()
        const instance = await buildInstance(definition, session.instance)
        swapForInstance(canvas, collectEdited(canvas, session), instance, {
          name: session.layerName,
          parentId: session.layerParentId,
        })
      }
      setEditSession(null)
      get().saveHistory()
    },
    restoreComponentEdit: () => {
      const { fabricCanvas: canvas, components, currentPageId, componentEdit } = get()
      if (!canvas || componentEdit) return
      try {
        const saved = localStorage.getItem(COMPONENT_EDIT_STORAGE_KEY)
        if (!saved) return
        const session = JSON.parse(saved) as ComponentEditSession
        if (session.pageId !== currentPageId) return
        const isStillEditing =
          Array.isArray(session.baselineIds) &&
          components.some((c) => c.id === session.componentId) &&
          !canvas.getObjects().some((o) => o.data?.id === session.instance?.id)
        setEditSession(isStillEditing ? session : null)
      } catch (e) {
        console.warn('Failed to restore component edit session:', e)
      }
    },
    detachInstance: () => {
      const canvas = get().fabricCanvas
      const active = canvas?.getActiveObject()
      if (!canvas || !isInstance(active)) return
      const id = active.data?.id
      const current = get().layers.find((l) => l.objectId === id)
      active.data = { id, lockAspect: active.data?.lockAspect }
      walkObjects(active, (o) => {
        if (o !== active) o.data = { ...o.data, id: crypto.randomUUID() }
      })
      renewStickyIds(active.getObjects())
      const created = createLayersFor(active, { name: current?.name, parentId: current?.parentId })
      set((s) => ({
        layers: s.layers.flatMap((l) => (l === current ? created : [l])),
      }))
      selectObjects(canvas, [active])
      canvas.fire('object:modified', { target: active })
    },
    setInstanceOverride: (nodeId, patch) => {
      const canvas = get().fabricCanvas
      const active = canvas?.getActiveObject()
      if (!canvas || !isInstance(active) || !active.data) return
      const overrides = {
        ...active.data.overrides,
        [nodeId]: { ...active.data.overrides?.[nodeId], ...patch },
      }
      active.data = { ...active.data, overrides }
      applyOverrides(active, { [nodeId]: patch })
      active.setCoords()
      canvas.requestRenderAll()
      canvas.fire('object:modified', { target: active })
    },
    resetInstanceOverrides: async () => {
      const canvas = get().fabricCanvas
      const active = canvas?.getActiveObject()
      if (!canvas || !isInstance(active)) return
      const definition = get().components.find((c) => c.id === active.data?.componentId)
      if (!definition) return
      const next = await replaceInstance(canvas, active, definition, {
        ...readPlacement(active),
        overrides: undefined,
      })
      resolveTokens(canvas)
      canvas.requestRenderAll()
      if (next) canvas.fire('object:modified', { target: next })
    },
    syncCanvasInstances: async () => {
      const canvas = get().fabricCanvas
      if (!canvas) return
      await syncInstances(canvas, get().components)
      resolveTokens(canvas)
    },
  }
}

// 手動リサイズ後の寸法を記録し、元コンポーネントの更新後も大きさを保つ
export const recordInstanceResize = (obj: fabric.Object, scaleFactor?: number): void => {
  if (!isInstance(obj) || !obj.data) return
  if (scaleFactor === undefined) {
    obj.data = { ...obj.data, size: getObjectSize(obj) }
    return
  }
  obj.data = {
    ...obj.data,
    styleScale: (obj.data.styleScale ?? 1) * scaleFactor,
    ...(obj.data.size && { size: getObjectSize(obj) }),
  }
}

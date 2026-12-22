import type { StateCreator } from 'zustand'
import { fabric } from 'fabric'
import type { CanvasStore } from '../store'
import type { Layer } from '@/types'
import {
  cloneLayers,
  collectLayers,
  enliven,
  getObjectsCenter,
  getSelectedRoots,
  remapIds,
  selectObjects,
  serializeObject,
  takeSelectedRoots,
  type ClipboardData,
} from '../editor/objectGraph'
import { createLayersFor } from '../editor/layerFactory'
import { isStickyText, renewStickyIds, syncStickyPosition } from '../editor/sticky'
import { EDITOR_LABELS } from '../editor/labels'
import { getParentPlaneBox } from '../geometry/resize'

const PASTE_OFFSET = 10

export type AlignMode =
  | 'left'
  | 'center'
  | 'right'
  | 'top'
  | 'middle'
  | 'bottom'
  | 'distributeH'
  | 'distributeV'
export type StackMode = 'front' | 'back' | 'forward' | 'backward'

export interface PasteOptions {
  inPlace?: boolean
  at?: { x: number; y: number } | null
}

// 選択オブジェクトの複製・グループ化・整列・重なり順を扱うスライス。
// 単体/複数/グループ/付箋/インスタンスを同じ経路で処理し、ID とレイヤーの整合を保つ。
export interface EditSlice {
  clipboard: ClipboardData | null
  setClipboard: (data: ClipboardData | null) => void
  copySelection: () => void
  pasteClipboard: (options?: PasteOptions) => Promise<void>
  duplicateSelection: () => Promise<void>
  // Alt+ドラッグ用: 指定位置に複製を残し、ドラッグ中の選択は変えない
  leaveCopyAt: (obj: fabric.Object, left: number, top: number) => Promise<void>
  groupSelection: () => void
  ungroupSelection: () => void
  alignSelection: (mode: AlignMode) => void
  restackSelection: (mode: StackMode) => void
}

export const createEditSlice: StateCreator<CanvasStore, [], [], EditSlice> = (set, get) => {
  const copyRoots = (canvas: fabric.Canvas, roots: fabric.Object[]): ClipboardData => ({
    objects: roots.map(serializeObject),
    layers: collectLayers(
      get().layers,
      roots.flatMap((o) => o.data?.id ?? [])
    ),
    center: getObjectsCenter(roots),
    pasteCount: 0,
  })

  const insertCopies = async (
    data: ClipboardData,
    offset: { x: number; y: number },
    options: { suffix?: string; keepParent?: boolean; select?: boolean; index?: number }
  ): Promise<void> => {
    const canvas = get().fabricCanvas
    if (!canvas) return
    const pageId = get().currentPageId
    const { objects, idMap } = remapIds(data.objects)
    const copies = await enliven(objects)
    // 復元を待つ間にページが切り替わっていたら、別ページへ混入させない
    if (get().fabricCanvas !== canvas || get().currentPageId !== pageId) return

    const layers = cloneLayers(data.layers, idMap, options)
    copies.forEach((obj, i) => {
      obj.set({ left: (obj.left ?? 0) + offset.x, top: (obj.top ?? 0) + offset.y })
      obj.setCoords()
      if (options.index === undefined) canvas.add(obj)
      else canvas.insertAt(obj, options.index + i, false)
    })
    set((s) => ({ layers: [...layers, ...s.layers] }))
    get().syncLayerOrder()
    if (options.select !== false) selectObjects(canvas, copies)
    canvas.requestRenderAll()
    get().saveHistory()
  }

  return {
    clipboard: null,
    setClipboard: (data) => set({ clipboard: data }),
    copySelection: () => {
      const canvas = get().fabricCanvas
      if (!canvas) return
      const roots = takeSelectedRoots(canvas)
      if (roots.length === 0) return
      set({ clipboard: copyRoots(canvas, roots) })
      selectObjects(canvas, roots)
    },
    pasteClipboard: async (options) => {
      const { clipboard } = get()
      if (!clipboard) return
      const pasteCount = clipboard.pasteCount + 1
      // 続けて貼り付けても重ならないよう、回数に応じてずらす
      const offset = options?.inPlace
        ? { x: 0, y: 0 }
        : options?.at
          ? { x: options.at.x - clipboard.center.x, y: options.at.y - clipboard.center.y }
          : { x: PASTE_OFFSET * pasteCount, y: PASTE_OFFSET * pasteCount }
      set({ clipboard: { ...clipboard, pasteCount } })
      await insertCopies(clipboard, offset, {})
    },
    duplicateSelection: async () => {
      const canvas = get().fabricCanvas
      if (!canvas) return
      const roots = takeSelectedRoots(canvas)
      if (roots.length === 0) return
      const data = copyRoots(canvas, roots)
      const index = canvas.getObjects().indexOf(roots[roots.length - 1]) + 1
      await insertCopies(
        data,
        { x: PASTE_OFFSET, y: PASTE_OFFSET },
        { suffix: EDITOR_LABELS.copySuffix, keepParent: true, index }
      )
    },
    leaveCopyAt: async (obj, left, top) => {
      const canvas = get().fabricCanvas
      if (!canvas) return
      syncStickyPosition(canvas, obj)
      const roots = getSelectedRoots(canvas)
      const data = copyRoots(canvas, roots.includes(obj) ? roots : [obj])
      const index = canvas.getObjects().indexOf(roots[0] ?? obj)
      await insertCopies(
        data,
        { x: left - (obj.left ?? 0), y: top - (obj.top ?? 0) },
        { suffix: EDITOR_LABELS.copySuffix, keepParent: true, select: false, index }
      )
    },
    groupSelection: () => {
      const canvas = get().fabricCanvas
      if (!canvas) return
      if (getSelectedRoots(canvas).filter((o) => !isStickyText(o)).length < 2) return
      const roots = takeSelectedRoots(canvas)
      const topIndex = canvas.getObjects().indexOf(roots[roots.length - 1])
      canvas.remove(...roots)
      const id = crypto.randomUUID()
      const group = new fabric.Group(roots, { data: { id } })
      canvas.insertAt(group, topIndex - roots.length + 1, false)

      const objectIds = new Set(roots.flatMap((o) => o.data?.id ?? []))
      const { layers } = get()
      const children = layers.filter((l) => objectIds.has(l.objectId))
      const childIds = new Set(children.map((l) => l.id))
      const groupCount = layers.filter((l) => l.type === 'GROUP').length + 1
      const groupLayer: Layer = {
        id,
        name: `${EDITOR_LABELS.group} ${groupCount}`,
        visible: true,
        locked: false,
        objectId: id,
        type: 'GROUP',
        parentId: children[0]?.parentId,
        children: [...childIds],
        expanded: true,
      }
      set({
        layers: [
          groupLayer,
          ...layers.map((l) => (childIds.has(l.id) ? { ...l, parentId: id } : l)),
        ],
      })
      get().syncLayerOrder()
      selectObjects(canvas, [group])
      get().saveHistory()
    },
    ungroupSelection: () => {
      const canvas = get().fabricCanvas
      const active = canvas?.getActiveObject()
      if (!canvas || !active || active.type !== 'group') return
      const group = active as fabric.Group
      const index = canvas.getObjects().indexOf(group)
      if (index < 0) return
      const items = [...group.getObjects()]
      canvas.discardActiveObject()
      // destroy が子の座標・回転・拡大率を絶対値へ戻す（独自計算は二重適用でズレるため使わない）
      group.destroy()
      canvas.remove(group)
      renewStickyIds(items)

      const { layers } = get()
      const groupLayer = layers.find((l) => l.objectId === group.data?.id)
      const parentId = groupLayer?.parentId
      const created = items.flatMap((item) => {
        item.set({ selectable: true, evented: true })
        const known = item.data?.id && layers.some((l) => l.objectId === item.data?.id)
        return known ? [] : createLayersFor(item, { parentId })
      })
      items.forEach((item, i) => canvas.insertAt(item, index + i, false))
      set({
        layers: [
          ...created,
          ...layers
            .filter((l) => l !== groupLayer)
            .map((l) => (groupLayer && l.parentId === groupLayer.id ? { ...l, parentId } : l)),
        ],
      })
      get().syncLayerOrder()
      selectObjects(canvas, items)
      get().saveHistory()
    },
    alignSelection: (mode) => {
      const canvas = get().fabricCanvas
      if (!canvas) return
      const isDistribute = mode === 'distributeH' || mode === 'distributeV'
      const count = getSelectedRoots(canvas).filter((o) => !isStickyText(o)).length
      if (count < (isDistribute ? 3 : 2)) return
      const roots = takeSelectedRoots(canvas)
      // 原点や回転に左右されないよう、left/top ではなく外接矩形で揃える
      const items = roots
        .filter((o) => !isStickyText(o))
        .map((obj) => ({ obj, box: getParentPlaneBox(obj) }))
      const left = Math.min(...items.map((i) => i.box.left))
      const right = Math.max(...items.map((i) => i.box.right))
      const top = Math.min(...items.map((i) => i.box.top))
      const bottom = Math.max(...items.map((i) => i.box.bottom))
      const move = (obj: fabric.Object, dx: number, dy: number) => {
        obj.set({ left: (obj.left ?? 0) + dx, top: (obj.top ?? 0) + dy })
        obj.setCoords()
        syncStickyPosition(canvas, obj)
      }
      if (isDistribute) {
        const [start, end] =
          mode === 'distributeH' ? (['left', 'right'] as const) : (['top', 'bottom'] as const)
        const sorted = [...items].sort((a, b) => a.box[start] - b.box[start])
        const span = mode === 'distributeH' ? right - left : bottom - top
        const used = sorted.reduce((sum, i) => sum + i.box[end] - i.box[start], 0)
        const gap = (span - used) / (sorted.length - 1)
        let cursor = sorted[0].box[start]
        sorted.forEach(({ obj, box }) => {
          const delta = cursor - box[start]
          move(obj, mode === 'distributeH' ? delta : 0, mode === 'distributeV' ? delta : 0)
          cursor += box[end] - box[start] + gap
        })
      } else {
        items.forEach(({ obj, box }) => {
          const deltas: Record<
            Exclude<AlignMode, 'distributeH' | 'distributeV'>,
            [number, number]
          > = {
            left: [left - box.left, 0],
            center: [(left + right - box.left - box.right) / 2, 0],
            right: [right - box.right, 0],
            top: [0, top - box.top],
            middle: [0, (top + bottom - box.top - box.bottom) / 2],
            bottom: [0, bottom - box.bottom],
          }
          move(obj, ...deltas[mode])
        })
      }
      selectObjects(canvas, roots)
      canvas.fire('object:modified', { target: canvas.getActiveObject() ?? undefined })
    },
    restackSelection: (mode) => {
      const canvas = get().fabricCanvas
      if (!canvas) return
      const roots = getSelectedRoots(canvas)
      if (roots.length === 0) return
      const selected = new Set(roots)
      const all = canvas.getObjects()
      const rest = all.filter((o) => !selected.has(o))
      const before = rest.filter((o) => all.indexOf(o) < all.indexOf(roots[0])).length
      const position = { front: rest.length, back: 0, forward: before + 1, backward: before - 1 }[
        mode
      ]
      const at = Math.max(0, Math.min(rest.length, position))
      const ordered = [...rest.slice(0, at), ...roots, ...rest.slice(at)]
      ordered.forEach((obj, i) => canvas.moveTo(obj, i))
      get().syncLayerOrder()
      canvas.requestRenderAll()
      canvas.fire('object:modified', { target: canvas.getActiveObject() ?? undefined })
    },
  }
}

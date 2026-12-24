import type { StateCreator } from 'zustand'
import type { CanvasStore } from '../store'
import { refreshPointerAction } from '../canvas/pointerAction'
import { clampZoom, fitToBox, MAX_ZOOM, MIN_ZOOM, nextZoomStep, zoomAt } from '../canvas/viewport'
import { getSceneBox, unionBoxes } from '../geometry/absolute'
import { getActiveTarget } from '../text/editingOwner'

export { MIN_ZOOM, MAX_ZOOM }

// 全体表示と選択範囲の表示で、これ以上は拡大しない（%）
const MAX_FIT_ZOOM = 100
const MAX_SELECTION_ZOOM = 200

// 画面の移動・拡大を扱うスライス。
export interface ViewportSlice {
  zoom: number
  setZoom: (zoom: number) => void
  // 数値表示だけを更新する（ホイール操作など、すでに画面へ反映済みのとき）
  setZoomValue: (zoom: number) => void
  zoomIn: () => void
  zoomOut: () => void
  zoomToFit: () => void
  zoomToSelection: () => void
  resetZoom: () => void
}

export const createViewportSlice: StateCreator<CanvasStore, [], [], ViewportSlice> = (set, get) => {
  const apply = (percent: number) => {
    const canvas = get().fabricCanvas
    if (canvas) refreshPointerAction(canvas)
    canvas?.requestRenderAll()
    set({ zoom: Math.round(percent) })
  }
  return {
    zoom: 100,
    setZoom: (zoom) => {
      const canvas = get().fabricCanvas
      const percent = clampZoom(zoom)
      // ボタンやキーでの拡大縮小は、画面の中央を基準にする
      if (canvas) zoomAt(canvas, { x: canvas.getWidth() / 2, y: canvas.getHeight() / 2 }, percent)
      apply(percent)
    },
    setZoomValue: (zoom) => set({ zoom }),
    zoomIn: () => get().setZoom(nextZoomStep(get().zoom, 1)),
    zoomOut: () => get().setZoom(nextZoomStep(get().zoom, -1)),
    zoomToFit: () => {
      const canvas = get().fabricCanvas
      if (!canvas) return
      const boxes = canvas
        .getObjects()
        .filter((o) => o.visible !== false)
        .map(getSceneBox)
      if (boxes.length === 0) get().resetZoom()
      else apply(fitToBox(canvas, unionBoxes(boxes), MAX_FIT_ZOOM))
    },
    zoomToSelection: () => {
      const canvas = get().fabricCanvas
      const target = getActiveTarget(canvas)
      if (canvas && target) apply(fitToBox(canvas, getSceneBox(target), MAX_SELECTION_ZOOM))
    },
    resetZoom: () => get().setZoom(100),
  }
}

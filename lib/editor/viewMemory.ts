import type { fabric } from 'fabric'
import { centerOn, getViewCenter } from '../canvas/viewport'

export const VIEWS_STORAGE_KEY = 'twb-views'

// 画面の中央に見えている位置（ボードの座標）と、拡大率（%）
export interface View {
  x: number
  y: number
  zoom: number
}

interface ViewMemory {
  // 最後に開いていたページ
  pageId?: string
  views: Record<string, View>
}

const isView = (raw: unknown): raw is View => {
  const { x, y, zoom } = (raw ?? {}) as Partial<View>
  return [x, y, zoom].every((n) => Number.isFinite(n)) && (zoom as number) > 0
}

const readMemory = (): ViewMemory => {
  try {
    const raw = JSON.parse(localStorage.getItem(VIEWS_STORAGE_KEY) ?? '{}') as Partial<ViewMemory>
    const views = Object.entries(raw.views ?? {}).filter(([, view]) => isView(view))
    return { pageId: raw.pageId, views: Object.fromEntries(views) }
  } catch {
    return { views: {} }
  }
}

export const getLastPageId = (): string | undefined => readMemory().pageId

// いま見ている場所を控える。無くなったページの分は、ここで捨てる
export const rememberView = (canvas: fabric.Canvas, pageId: string, pageIds: string[]): void => {
  const { views } = readMemory()
  const current: View = { ...getViewCenter(canvas), zoom: canvas.getZoom() * 100 }
  const kept = Object.entries({ ...views, [pageId]: current }).filter(([id]) =>
    pageIds.includes(id)
  )
  try {
    localStorage.setItem(
      VIEWS_STORAGE_KEY,
      JSON.stringify({ pageId, views: Object.fromEntries(kept) })
    )
  } catch {
    // 控えられなくても、次に開いたときに全体が表示されるだけなので無視する
  }
}

// 前に見ていた場所を表示する。控えが無いページでは false
export const restoreView = (canvas: fabric.Canvas, pageId: string): boolean => {
  const view = readMemory().views[pageId]
  if (view) centerOn(canvas, view, view.zoom)
  else canvas.setViewportTransform([1, 0, 0, 1, 0, 0])
  return !!view
}

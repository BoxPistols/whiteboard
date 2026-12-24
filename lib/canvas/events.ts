import type { fabric } from 'fabric'

export type CanvasEvent = fabric.IEvent & {
  transform?: fabric.Transform & { action?: string }
  isClick?: boolean
}

// 線の端点を動かしている間に出すイベント
export const ENDPOINT_MOVE_EVENT = 'object:endpoint'
// フレームの見出しを書き換えるときに出すイベント
export const FRAME_RENAME_EVENT = 'frame:rename'
// キャンバスを片付ける直前に出すイベント。片付けると中身が消えるため、保存はここで済ませる
export const CANVAS_CLOSE_EVENT = 'canvas:close'

type Handlers = Record<string, (event: CanvasEvent) => void>

// まとめて登録し、まとめて外すための関数を返す
export const listen = (canvas: fabric.Canvas, handlers: Handlers): (() => void) => {
  const entries = Object.entries(handlers) as [string, (e: fabric.IEvent) => void][]
  entries.forEach(([name, handler]) => canvas.on(name, handler))
  return () => entries.forEach(([name, handler]) => canvas.off(name, handler))
}

// 画面全体の描画か（サムネイルや画像の書き出しなど、別の描画先のときは false）
export const isScreenRender = (canvas: fabric.Canvas, event: CanvasEvent): boolean =>
  (event as { ctx?: CanvasRenderingContext2D }).ctx === canvas.getContext()

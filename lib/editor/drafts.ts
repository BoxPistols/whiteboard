import type { fabric } from 'fabric'

// 描きかけの図形をボードに表示する。保存・履歴・書き出し・クリックの対象には含めない
export const addDraft = (canvas: fabric.Canvas, obj: fabric.Object): void => {
  obj.set({ excludeFromExport: true, selectable: false, evented: false })
  canvas.add(obj)
}

// 描き終えた図形を、ふつうの要素にする
export const releaseDraft = (obj: fabric.Object): void => {
  obj.set({ excludeFromExport: false, selectable: true, evented: true })
}

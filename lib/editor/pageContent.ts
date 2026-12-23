import type { fabric } from 'fabric'
import type { SerializedCanvas } from '../canvas/serialize'
import { migrateCanvasJson } from '../label/legacySticky'
import type { Page } from '../storeHelpers'

const parsePage = ({ canvasData }: Page): SerializedCanvas | null => {
  if (!canvasData) return null
  const json = migrateCanvasJson(JSON.parse(canvasData) as SerializedCanvas)
  // 何も書かれないまま保存された文字は、見えないまま残るため取り除く
  const objects = json.objects.filter(
    (o) => !(o.type === 'textbox' && typeof o.text === 'string' && !o.text.trim())
  )
  return { ...json, objects }
}

// ページの内容をボードに広げる
export const loadPageContent = async (canvas: fabric.Canvas, page: Page): Promise<void> => {
  const content = parsePage(page)
  if (!content) {
    canvas.clear()
    return
  }
  await new Promise<void>((resolve) => canvas.loadFromJSON(content, () => resolve()))
}

import type { fabric } from 'fabric'
import { walkObjects } from '../geometry/resize'
import type { Page } from '../storeHelpers'

interface BoardState {
  fabricCanvas: fabric.Canvas | null
  pages: Page[]
  currentPageId: string
}

const countOnCanvas = (canvas: fabric.Canvas, componentId: string): number => {
  let count = 0
  canvas.getObjects().forEach((root) =>
    walkObjects(root, (obj) => {
      if (obj.data?.componentId === componentId) count += 1
    })
  )
  return count
}

// ページのデータは画像を含むと数MBになるため、読み解かずに文字列のまま探す。
// 利用者が書いた文章の " には必ず \ が付くので、同じ並びの文章を数えてしまうことはない
const countInPage = ({ canvasData }: Page, componentId: string): number =>
  (canvasData?.split(`"componentId":${JSON.stringify(componentId)}`).length ?? 1) - 1

// 部品がボードで使われている数。すべてのページを合わせ、グループやほかの部品の中にあるものも1個と数える。
// 置いてある分だけを数えるため、一覧にあるだけの部品の中で使われている分は入らない。
// 開いていないページの入れ子は、最後に開いたときの中身で数える（元の部品をその後に編集していると、ずれる）
export const countUsage = (
  { fabricCanvas, pages, currentPageId }: BoardState,
  componentId: string
): number =>
  pages.reduce(
    (total, page) =>
      total +
      (fabricCanvas && page.id === currentPageId
        ? countOnCanvas(fabricCanvas, componentId)
        : countInPage(page, componentId)),
    0
  )

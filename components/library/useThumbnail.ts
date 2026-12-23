import { useEffect, useReducer } from 'react'
import { fabric } from 'fabric'
import type { ComponentContent } from '@/lib/components/componentTypes'
import { getBoardColor } from '@/lib/editor/boardTone'
import { enliven, type SerializedObject } from '@/lib/editor/objectGraph'
import { applyCurrentStyles } from '@/lib/slices/componentHelpers'
import { useCanvasStore, type CanvasStore } from '@/lib/store'

const PICTURE_SIZE = 192
// 長い線は、全体を収めると細くなりすぎて消える。縦横の比がこれを超える分は切り、真ん中だけを写す
const MAX_RATIO = 64

// 絵と、描いたときのボードの色・トークン
interface Drawing extends Pick<CanvasStore, 'tokensData'> {
  background: string
  picture: string
}
// 描いた絵の控え。タブを切り替えて戻ったときに、描き直しを待たせない
const drawings = new WeakMap<SerializedObject, Drawing>()

const draw = async ({ node, width, height }: ComponentContent): Promise<string> => {
  const [group] = await enliven([node])
  const { getState } = useCanvasStore
  const canvas = new fabric.StaticCanvas(null, { renderOnAddRemove: false })
  canvas.add(group)
  applyCurrentStyles(getState, canvas as fabric.Canvas)
  const limit = Math.max(Math.min(width, height), 1) * MAX_RATIO
  const area = { width: Math.min(width, limit), height: Math.min(height, limit) }
  const multiplier = PICTURE_SIZE / Math.max(area.width, area.height, 1)
  // 絵の大きさは整数に切り捨てられ、端の細い枠線が消えることがあるため、周りを1画素ずつ余分に写す
  const margin = 1 / multiplier
  const picture = canvas.toDataURL({
    format: 'png',
    left: (width - area.width) / 2 - margin,
    top: (height - area.height) / 2 - margin,
    width: area.width + margin * 2,
    height: area.height + margin * 2,
    multiplier,
  })
  canvas.dispose()
  return picture
}

// 部品の絵。保存してある絵は作ったときの色のままで、ボードの色を変えると背景に埋もれるため、
// いまのボードに置いたときと同じ色で描き直す。絵は、ボードの色の上に載せて見せる
export const useThumbnail = (content: ComponentContent): string => {
  const { node, thumbnail } = content
  const background = useCanvasStore(getBoardColor)
  // tokensVersion は、保存してあるトークンを読み直したときに増えないため、中身で見分ける
  const tokensData = useCanvasStore((s) => s.tokensData)
  const [, refresh] = useReducer((count: number) => count + 1, 0)

  useEffect(() => {
    const last = drawings.get(node)
    if (last?.background === background && last.tokensData === tokensData) return
    let isStale = false
    const redraw = async () => {
      try {
        const picture = await draw(content)
        if (isStale) return
        drawings.set(node, { picture, background, tokensData })
        refresh()
      } catch (e) {
        console.error('Failed to draw a component picture:', e)
      }
    }
    // 件数が多くても操作が止まらないよう、1枚ごとに画面の更新を挟む
    const timer = setTimeout(redraw)
    return () => {
      isStale = true
      clearTimeout(timer)
    }
  }, [content, node, background, tokensData])

  return drawings.get(node)?.picture ?? thumbnail
}

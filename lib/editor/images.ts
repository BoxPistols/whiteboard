import { fabric } from 'fabric'
import { getVisibleBox, getViewCenter } from '../canvas/viewport'
import { downscaleImageDataUrl } from '../canvasUtils'
import type { Point2D } from '../geometry/linear'
import { useCanvasStore } from '../store'

// 置いた画像が、見えている範囲のこの割合に収まるようにする
const MAX_VIEW_RATIO = 0.5
// まとめて置くとき、重なりきらないようにずらす幅
const STACK_OFFSET = 24

const readAsDataUrl = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })

const loadImage = (url: string): Promise<fabric.Image> =>
  new Promise((resolve, reject) => {
    fabric.Image.fromURL(url, (image) => {
      if (image?.width) resolve(image)
      else reject(new Error('Failed to decode image'))
    })
  })

export const isImageFile = (file: File): boolean => file.type.startsWith('image/')

// 画像ファイルをボードに置く。読めなかったファイルは飛ばし、置けた枚数を返す
export const insertImageFiles = async (files: File[], at?: Point2D | null): Promise<number> => {
  const canvas = useCanvasStore.getState().fabricCanvas
  if (!canvas) return 0
  const center = at ?? getViewCenter(canvas)
  const view = getVisibleBox(canvas)
  const images: fabric.Image[] = []
  for (const file of files.filter(isImageFile)) {
    try {
      const image = await loadImage(await downscaleImageDataUrl(await readAsDataUrl(file)))
      const { width = 1, height = 1 } = image
      const scale = Math.min(
        1,
        (view.width * MAX_VIEW_RATIO) / width,
        (view.height * MAX_VIEW_RATIO) / height
      )
      const shift = images.length * STACK_OFFSET
      image.set({
        scaleX: scale,
        scaleY: scale,
        left: center.x + shift - (width * scale) / 2,
        top: center.y + shift - (height * scale) / 2,
        data: { id: crypto.randomUUID() },
      })
      images.push(image)
    } catch (e) {
      console.warn('Failed to insert image:', e)
    }
  }
  // 読み込みを待つ間にページが閉じられていたら何もしない
  if (useCanvasStore.getState().fabricCanvas !== canvas) return 0
  useCanvasStore.getState().insertObjects(images)
  return images.length
}

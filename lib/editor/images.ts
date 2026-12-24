import { fabric } from 'fabric'
import { getVisibleBox, getViewCenter } from '../canvas/viewport'
import { downscaleImageDataUrl } from '../canvasUtils'
import type { Point2D } from '../geometry/linear'
import { useCanvasStore } from '../store'
import { NOTICE_LABELS } from './labels'
import { moveToOpenSpot } from './openSpot'

// 置いた画像が、見えている範囲のこの割合に収まるようにする
const MAX_VIEW_RATIO = 0.5
// まとめて置くとき、重なりきらないようにずらす幅
const STACK_OFFSET = 24
// 読み込みにこれより時間がかかるときは、待っていることを知らせる
const SLOW_MS = 500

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

// 読めなかったファイルは飛ばす
const loadImageFiles = async (files: File[]): Promise<fabric.Image[]> => {
  const images: fabric.Image[] = []
  for (const file of files) {
    try {
      images.push(await loadImage(await downscaleImageDataUrl(await readAsDataUrl(file))))
    } catch (e) {
      console.warn('Failed to insert image:', e)
    }
  }
  return images
}

// 待っている間だけ「読み込んでいます」と出す
const withLoadingNotice = async <T>(task: Promise<T>): Promise<T> => {
  const { showNotice, hideNotice } = useCanvasStore.getState()
  const timer = setTimeout(() => showNotice(NOTICE_LABELS.imageLoading, undefined, true), SLOW_MS)
  try {
    return await task
  } finally {
    clearTimeout(timer)
    if (useCanvasStore.getState().notice?.text === NOTICE_LABELS.imageLoading) hideNotice()
  }
}

// 画像ファイルをボードに置く。読めなかったファイルがあれば false を返す
export const insertImageFiles = async (files: File[], at?: Point2D | null): Promise<boolean> => {
  const { fabricCanvas: canvas, currentPageId } = useCanvasStore.getState()
  const targets = files.filter(isImageFile)
  if (!canvas || targets.length === 0) return true
  const center = at ?? getViewCenter(canvas)
  const view = getVisibleBox(canvas)
  const images = await withLoadingNotice(loadImageFiles(targets))
  const { insertObjects, showNotice, ...now } = useCanvasStore.getState()
  // ボードが閉じられたときは、知らせる相手もいない
  if (now.fabricCanvas !== canvas) return true
  const isComplete = images.length === targets.length
  if (images.length === 0) return isComplete
  if (now.currentPageId !== currentPageId) {
    showNotice(NOTICE_LABELS.imagePageChanged)
    return isComplete
  }
  images.forEach((image, i) => {
    const { width = 1, height = 1 } = image
    const scale = Math.min(
      1,
      (view.width * MAX_VIEW_RATIO) / width,
      (view.height * MAX_VIEW_RATIO) / height
    )
    image.set({
      scaleX: scale,
      scaleY: scale,
      left: center.x + i * STACK_OFFSET - (width * scale) / 2,
      top: center.y + i * STACK_OFFSET - (height * scale) / 2,
      data: { id: crypto.randomUUID() },
    })
  })
  moveToOpenSpot(canvas, images)
  insertObjects(images)
  return isComplete
}

import type { Point2D } from '../geometry/linear'
import { useCanvasStore } from '../store'
import { importBoardFile } from './exportBoard'
import { insertImageFiles, isImageFile } from './images'

// 選んだり落としたりしたファイルを開く。画像はボードに置き、書き出した JSON はページとして加える
export const openFiles = async (files: File[], at?: Point2D | null): Promise<void> => {
  const { setLoadNotice } = useCanvasStore.getState()
  setLoadNotice(null)
  try {
    if (!(await insertImageFiles(files, at))) throw new Error('Failed to read an image')
    for (const file of files.filter((f) => !isImageFile(f))) await importBoardFile(file)
  } catch (e) {
    console.error('Failed to open a file:', e)
    setLoadNotice('unsupportedFile')
  }
}

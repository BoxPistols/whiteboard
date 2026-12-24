import type { fabric } from 'fabric'
import { getActiveEditor } from '../text/writing'
import { isPointerActionActive, isPointerHeld } from './pointerAction'

const RETRY_MS = 300

interface IdleTask {
  run: () => void
  cancel: () => void
}

const isBusy = (canvas: fabric.Canvas): boolean =>
  isPointerHeld(canvas) || isPointerActionActive(canvas) || !!getActiveEditor(canvas)

// 動かしている・描いている・書いている途中なら、終わるまで待って行う。
// ボードの色を変えると、いまの状態を記録し直す。途中の状態を記録すると、始める前に戻せなくなるため
export const createIdleTask = (
  getCanvas: () => fabric.Canvas | null,
  task: () => void
): IdleTask => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const cancel = () => clearTimeout(timer)
  const run = () => {
    cancel()
    const canvas = getCanvas()
    if (canvas && isBusy(canvas)) timer = setTimeout(run, RETRY_MS)
    else task()
  }
  return { run, cancel }
}

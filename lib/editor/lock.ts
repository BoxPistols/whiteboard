import type { fabric } from 'fabric'
import { isFrame } from '../frames/frames'

// 要素を、選べず動かせない状態にする（false で元に戻す）
export const applyLock = (obj: fabric.Object, isLocked: boolean): void => {
  obj.set({
    selectable: !isLocked,
    evented: !isLocked,
    hasControls: !isLocked,
    lockMovementX: isLocked,
    lockMovementY: isLocked,
    lockScalingX: isLocked,
    lockScalingY: isLocked,
    // フレームは、ロックしていなくても傾けられない
    lockRotation: isLocked || isFrame(obj),
  })
}

import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { useCanvasStore } from '@/lib/store'
import {
  applyResize,
  captureGeometry,
  getOuterSize,
  type GeometrySnapshot,
} from '@/lib/geometry/resize'
import { listen, type CanvasEvent } from '@/lib/canvas/events'
import { ACTION_CANCEL_EVENT } from '@/lib/canvas/pointerAction'
import { recordInstanceResize } from '@/lib/components/instanceChanges'
import { isAspectLocked } from '@/lib/editor/objectProps'
import { releaseScaledRefs } from '@/lib/tokens/releaseScaledRefs'

const HORIZONTAL_HANDLES = ['ml', 'mr']
const VERTICAL_HANDLES = ['mt', 'mb']

interface ResizeSession {
  snapshot: GeometrySnapshot
  factor: number
  isScale: boolean
  // 片方の向きだけを変えているときの、その向き
  axis?: 'width' | 'height'
}

// ハンドルでの拡大縮小を、図形の寸法変更へ置き換える。
// fabric の拡大率に任せると線幅・矢じり・文字まで歪むため、毎フレーム開始時の形状から組み直す。
export const useSmartResize = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    let session: ResizeSession | null = null

    const handleStart = (e: CanvasEvent) => {
      const target = e.transform?.target
      session = target
        ? {
            snapshot: captureGeometry(target),
            factor: 1,
            isScale: false,
          }
        : null
    }

    const handleScaling = (e: CanvasEvent) => {
      const { transform } = e
      if (!transform || !session || session.snapshot.obj !== transform.target) return
      const { target, corner } = transform
      const { snapshot } = session
      const current = getOuterSize(target)
      const w = current.width / Math.max(snapshot.outer.width, 1)
      const h = current.height / Math.max(snapshot.outer.height, 1)
      const isHorizontal = HORIZONTAL_HANDLES.includes(corner)
      const isVertical = VERTICAL_HANDLES.includes(corner)
      const isCorner = !isHorizontal && !isVertical

      const isScale = useCanvasStore.getState().scaleMode
      const isShift = isCorner && !!(e.e as MouseEvent | undefined)?.shiftKey
      // 比率固定の要素では、Shift を押している間だけ自由変形にする（固定なしなら逆）
      const isUniform = isScale || isAspectLocked(target) !== isShift
      const diagonal =
        (current.width + current.height) / Math.max(snapshot.outer.width + snapshot.outer.height, 1)
      const uniform = isCorner ? diagonal : isHorizontal ? w : h
      // 文字の角をつかんだら、箱の幅ではなく文字の大きさを変える
      const isText = snapshot.kind === 'text' || (snapshot.kind === 'textbox' && isCorner)
      const fx = isUniform || isText ? uniform : isVertical ? 1 : w
      const fy = isUniform || isText ? uniform : isHorizontal ? 1 : h

      const { originX, originY } = transform
      const point = target.translateToOriginPoint(target.getCenterPoint(), originX, originY)
      applyResize(snapshot, fx, fy, isScale ? 'scale' : 'resize', { point, originX, originY })

      session.factor = fx
      session.isScale = isScale
      session.axis = isUniform || isText || isCorner ? undefined : isHorizontal ? 'width' : 'height'
    }

    // 保存・履歴の記録（object:modified）より先に、インスタンスの寸法を確定させる
    const handleModified = (e: CanvasEvent) => {
      if (!session || session.snapshot.obj !== e.target || !e.transform) return
      const { isScale, factor, snapshot, axis } = session
      if (e.transform.action?.startsWith('scale')) {
        recordInstanceResize(snapshot.obj, isScale ? factor : undefined, axis && [axis])
        releaseScaledRefs(snapshot)
      }
      session = null
    }

    // 文字の幅を手で決めたら、以後は書いた長さに合わせて広げない
    const handleResizing = ({ target }: CanvasEvent) => {
      if (target?.data?.isAutoWidth) target.data = { ...target.data, isAutoWidth: false }
    }

    return listen(canvas, {
      'before:transform': handleStart,
      'object:scaling': handleScaling,
      'object:resizing': handleResizing,
      'object:modified': handleModified,
      [ACTION_CANCEL_EVENT]: () => {
        session = null
      },
    })
  }, [canvas])
}

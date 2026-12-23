import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { useCanvasStore } from '@/lib/store'
import {
  captureGeometry,
  createResizer,
  getOuterSize,
  type GeometrySnapshot,
  type Size,
} from '@/lib/geometry/resize'
import { listen, type CanvasEvent } from '@/lib/canvas/events'
import { ACTION_CANCEL_EVENT } from '@/lib/canvas/pointerAction'
import { recordInstanceResize } from '@/lib/components/instanceChanges'
import { isAspectLocked } from '@/lib/editor/objectProps'
import { createResizeSnapper } from '@/lib/editor/resizeSnap'
import { releaseScaledRefs } from '@/lib/tokens/releaseScaledRefs'

const HORIZONTAL_HANDLES = ['ml', 'mr']
const VERTICAL_HANDLES = ['mt', 'mb']

interface ResizeSession {
  snapshot: GeometrySnapshot
  resize: ReturnType<typeof createResizer>
  isLocked: boolean
  factor: number
  isScale: boolean
  // 片方の向きだけを変えているときの、その向き
  axis?: 'width' | 'height'
  // 動かす・回すだけのときは無い
  snap: ReturnType<typeof createResizeSnapper> | null
}

const isScaleAction = (action?: string): boolean => !!action?.startsWith('scale')
const isResizeAction = (action?: string): boolean => isScaleAction(action) || action === 'resizing'

// 比を保つときに、fabric が求めた大きさ（縦横で倍率が違う）を、同じ倍率の大きさに直す
const keepRatio = (base: Size, { width, height }: Partial<Size>): Partial<Size> => {
  const isBoth = width !== undefined && height !== undefined
  if (!isBoth) return { width, height }
  const factor = (width + height) / (base.width + base.height)
  return { width: base.width * factor, height: base.height * factor }
}

// ハンドルでの拡大縮小を、図形の寸法変更へ置き換える。
// fabric の拡大率に任せると線幅・矢じり・文字まで歪むため、毎フレーム開始時の形状から組み直す。
export const useSmartResize = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    let session: ResizeSession | null = null

    const handleStart = (e: CanvasEvent) => {
      const target = e.transform?.target
      if (!target) {
        session = null
        return
      }
      const snapshot = captureGeometry(target)
      const isMoving = !isResizeAction(e.transform?.action)
      session = {
        snapshot,
        resize: createResizer(snapshot),
        isLocked: isAspectLocked(target),
        factor: 1,
        isScale: false,
        snap: isMoving ? null : createResizeSnapper(canvas, target),
      }
    }

    const handleScaling = (e: CanvasEvent) => {
      const { transform } = e
      if (!transform || !session?.snap || session.snapshot.obj !== transform.target) return
      const { target, corner, originX, originY } = transform
      const { snapshot, isLocked } = session
      const { width, height } = getOuterSize(target)
      const isHorizontal = HORIZONTAL_HANDLES.includes(corner)
      const isVertical = VERTICAL_HANDLES.includes(corner)
      const isCorner = !isHorizontal && !isVertical

      const isScale = useCanvasStore.getState().scaleMode
      const isShift = isCorner && !!(e.e as MouseEvent | undefined)?.shiftKey
      // 比率固定の要素では、Shift を押している間だけ自由変形にする（固定なしなら逆）。
      // 文字の角をつかんだら、箱の幅ではなく文字の大きさを変える
      const isUniform = isLocked !== isShift || (snapshot.kind === 'textbox' && isCorner)
      const point = target.translateToOriginPoint(target.getCenterPoint(), originX, originY)
      const isEqual = isUniform || isScale || snapshot.kind === 'text'
      const sizes = {
        ...(!isVertical && { width }),
        ...(!isHorizontal && { height }),
      }
      const snapped = session.snap(e.e, {
        transform,
        anchor: point,
        sizes: isEqual ? keepRatio(snapshot.outer, sizes) : sizes,
        isUniform: isEqual,
      })
      session.factor = session.resize(
        { mode: isScale ? 'scale' : 'resize', isUniform, ...snapped.sizes },
        { point, originX, originY }
      )
      snapped.showGuides()
      session.isScale = isScale
      session.axis = isUniform || isCorner ? undefined : isHorizontal ? 'width' : 'height'
    }

    // 保存・履歴の記録（object:modified）より先に、インスタンスの寸法を確定させる
    const handleModified = (e: CanvasEvent) => {
      if (!session || session.snapshot.obj !== e.target || !e.transform) return
      const { isScale, factor, snapshot, axis } = session
      if (isScaleAction(e.transform.action)) {
        recordInstanceResize(snapshot.obj, isScale ? factor : undefined, axis && [axis])
        releaseScaledRefs(snapshot)
        useCanvasStore.getState().settleResized(snapshot.obj)
      }
      session = null
    }

    // 文字の幅を手で決めたら、以後は書いた長さに合わせて広げない
    const handleResizing = (e: CanvasEvent) => {
      const { target, transform } = e
      if (!target || !transform || !session?.snap) return
      if (target.data?.isAutoWidth) target.data = { ...target.data, isAutoWidth: false }
      const { originX, originY } = transform
      const point = target.translateToOriginPoint(target.getCenterPoint(), originX, originY)
      const { width } = getOuterSize(target)
      const { sizes, showGuides } = session.snap(e.e, {
        transform,
        anchor: point,
        sizes: { width },
        isUniform: false,
      })
      const added = (sizes.width ?? width) - width
      target.set('width', (target.width ?? 0) + added / (target.scaleX || 1))
      target.setPositionByOrigin(point, originX, originY)
      showGuides()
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

import { useEffect } from 'react'
import { fabric } from 'fabric'
import { useCanvasStore } from '@/lib/store'
import {
  applyResize,
  captureGeometry,
  getOuterSize,
  type GeometrySnapshot,
} from '@/lib/geometry/resize'
import { isAspectLocked, readObjectProps } from '@/lib/editor/objectProps'
import { fitStickyText } from '@/lib/editor/sticky'
import { recordInstanceResize } from '@/lib/slices/componentsSlice'

const HORIZONTAL_HANDLES = ['ml', 'mr']
const VERTICAL_HANDLES = ['mt', 'mb']

interface ResizeSession {
  snapshot: GeometrySnapshot
  stickyFontSize?: number
  factor: number
  isScale: boolean
}

type TransformEvent = fabric.IEvent & { transform?: fabric.Transform }

const findStickyText = (canvas: fabric.Canvas, obj: fabric.Object) =>
  obj.data?.stickyRole === 'bg'
    ? (canvas
        .getObjects()
        .find((o) => o.data?.stickyId === obj.data?.stickyId && o !== obj) as fabric.Textbox)
    : undefined

// ハンドルでの拡大縮小を、図形の寸法変更へ置き換える。
// fabric の拡大率に任せると線幅・矢じり・文字まで歪むため、毎フレーム開始時の形状から組み直す。
export const useSmartResize = (canvas: fabric.Canvas | null) => {
  const setSelectedObjectProps = useCanvasStore((s) => s.setSelectedObjectProps)

  useEffect(() => {
    if (!canvas) return
    let session: ResizeSession | null = null

    const handleStart = (e: TransformEvent) => {
      const target = e.transform?.target
      session = target
        ? {
            snapshot: captureGeometry(target),
            stickyFontSize: findStickyText(canvas, target)?.fontSize,
            factor: 1,
            isScale: false,
          }
        : null
    }

    const handleScaling = (e: TransformEvent) => {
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
      const fx = isUniform || snapshot.kind === 'text' ? uniform : isVertical ? 1 : w
      const fy = isUniform || snapshot.kind === 'text' ? uniform : isHorizontal ? 1 : h

      const { originX, originY } = transform
      const point = target.translateToOriginPoint(target.getCenterPoint(), originX, originY)
      applyResize(snapshot, fx, fy, isScale ? 'scale' : 'resize', { point, originX, originY })

      session.factor = fx
      session.isScale = isScale
      const stickyText = findStickyText(canvas, target)
      if (stickyText && session.stickyFontSize) {
        stickyText.set({ fontSize: session.stickyFontSize * (isScale ? fx : 1) })
        fitStickyText(canvas, target)
      }
      if (target.type !== 'activeSelection') setSelectedObjectProps(readObjectProps(target))
    }

    // 保存・履歴の記録（object:modified）より先に、インスタンスの寸法を確定させる
    const handleModified = (e: TransformEvent) => {
      if (!session || session.snapshot.obj !== e.target || !e.transform) return
      const wasScaled = e.transform.action?.startsWith('scale')
      const targets =
        e.target?.type === 'activeSelection'
          ? (e.target as fabric.ActiveSelection).getObjects()
          : e.target
            ? [e.target]
            : []
      const { isScale, factor } = session
      if (wasScaled) targets.forEach((o) => recordInstanceResize(o, isScale ? factor : undefined))
      session = null
    }

    canvas.on('before:transform', handleStart)
    canvas.on('object:scaling', handleScaling)
    canvas.on('object:modified', handleModified)
    return () => {
      canvas.off('before:transform', handleStart)
      canvas.off('object:scaling', handleScaling)
      canvas.off('object:modified', handleModified)
    }
  }, [canvas, setSelectedObjectProps])
}

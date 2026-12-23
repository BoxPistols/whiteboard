import type { fabric } from 'fabric'
import type { Point2D } from '../geometry/linear'

export interface ActiveTransform extends fabric.Transform {
  actionPerformed?: boolean
}

// fabric の型定義に無い内部の値と関数を、型付きで扱うための窓口
export interface CanvasInternals {
  _objects: fabric.Object[]
  _activeObject: fabric.Object | null
  _target: fabric.Object | null | undefined
  _currentTransform: ActiveTransform | null
  _groupSelector: { ex: number; ey: number; left: number; top: number } | null
  _isCurrentlyDrawing?: boolean
  _iTextInstances?: fabric.IText[]
  upperCanvasEl: HTMLCanvasElement
  wrapperEl: HTMLDivElement
  contextTop: CanvasRenderingContext2D
  _toObject: (obj: fabric.Object, method: 'toObject', props: string[]) => unknown
  findTarget: (e: Event, skipGroup?: boolean) => fabric.Object | undefined
  _searchPossibleTargets: (objects: fabric.Object[], pointer: Point2D) => fabric.Object | undefined
  _collectObjects: (e: Event) => fabric.Object[]
  _performTransformAction: (e: Event, transform: ActiveTransform, pointer: Point2D) => void
  __onMouseMove: (e: Event) => void
  _onTouchStart: (e: TouchEvent) => void
  _onTouchEnd: (e: TouchEvent) => void
  // fabric が追っている指。無ければ null
  mainTouchId: number | null
  _cacheTransformEventData: (e: Event) => void
  _resetTransformEventData: () => void
  _renderBackground: (ctx: CanvasRenderingContext2D) => void
}

export const internalsOf = (canvas: fabric.StaticCanvas): CanvasInternals =>
  canvas as unknown as CanvasInternals

export interface GroupInternals {
  _objects: fabric.Object[]
  _restoreObjectsState: () => void
}

export const groupInternalsOf = (group: fabric.Object): GroupInternals =>
  group as unknown as GroupInternals

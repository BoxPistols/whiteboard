import { fabric } from 'fabric'
import { isFrame } from '../frames/frames'
import { isArrowObject, isLinearObject, type Point2D } from '../geometry/linear'
import { findHandle, HANDLE_SIZE, isRoomy, placeHandle } from './handles'
import { createLineEndControl } from './lineEndControl'
import { COMPONENT_COLOR, HANDLE_FILL, SELECTION_COLOR } from './uiColors'

// 回転のつまみは、上に出る操作バーと重ならないよう、要素の下に置く
const ROTATE_OFFSET = 24
const ROTATE_CURSOR = 'grab'

// 最後につかんだつまみを、fabric が控えておく場所
type HandleOwner = fabric.Object & { __corner: string | 0 }

const { drawControls } = fabric.Object.prototype
const { getVisibility } = fabric.Control.prototype
const { renderCircleControl } = (
  fabric as unknown as { controlsUtils: { renderCircleControl: fabric.Control['render'] } }
).controlsUtils

// 選択枠・ハンドルの見た目と出し方（シリアライズ対象外の既定値）
export const applySelectionStyle = (): void => {
  Object.assign(fabric.Object.prototype, {
    transparentCorners: false,
    cornerColor: HANDLE_FILL,
    cornerStrokeColor: SELECTION_COLOR,
    borderColor: SELECTION_COLOR,
    cornerSize: HANDLE_SIZE,
    lockScalingFlip: true,
    // インスタンスの中の要素など、グループの中にあるものは枠だけを示す
    // （fabric 5 はグループ内の要素のハンドルをつかめないため、出すと誤解を招く）
    drawControls(this: fabric.Object, ...args: Parameters<typeof drawControls>) {
      return this.group?.type === 'group' ? this : drawControls.apply(this, args)
    },
    _findTargetCorner(this: HandleOwner, pointer: Point2D, isTouch?: boolean): string | false {
      const isGrabbable = this.hasControls && !this.group && this.canvas?.getActiveObject() === this
      const key = isGrabbable ? findHandle(this, pointer, !!isTouch) : null
      this.__corner = key ?? 0
      return key ?? false
    },
  })
  Object.assign(fabric.Object.prototype.controls.mtr, {
    y: 0.5,
    offsetY: ROTATE_OFFSET,
    withConnection: false,
    cursorStyle: ROTATE_CURSOR,
    render: renderCircleControl,
  })
  Object.assign(fabric.Control.prototype, {
    // ロックした要素は、レイヤーの一覧から選んでも、つまみでは動かせないようにする
    getVisibility(this: fabric.Control, obj: fabric.Object, key: string) {
      return getVisibility.call(this, obj, key) && obj.selectable !== false && isRoomy(obj, this)
    },
    positionHandler(this: fabric.Control, dim: Point2D, matrix: number[]) {
      const { x, y } = placeHandle(this, dim.x, dim.y)
      return fabric.util.transformPoint(new fabric.Point(x, y), matrix)
    },
  })
}

const LINE_CONTROLS = { start: createLineEndControl(0), end: createLineEndControl(1) }

// 種別ごとの操作方法を設定する。controls は保存されないため canvas へ追加されるたびに呼ぶ
export const applyObjectBehavior = (obj: fabric.Object): void => {
  if (isLinearObject(obj)) {
    // 旧データで失われた矢印の種別を復元する
    if (isArrowObject(obj) && obj.data) obj.data.type = 'arrow'
    obj.controls = LINE_CONTROLS
    obj.hasBorders = false
    return
  }
  if (obj.type === 'textbox') {
    // 高さは文字の量で決まるため、上下のつまみは出さない
    obj.setControlsVisibility({ mt: false, mb: false })
    return
  }
  if (obj.type === 'i-text' || obj.type === 'text') {
    obj.setControlsVisibility({ ml: false, mr: false, mt: false, mb: false })
    return
  }
  if (isFrame(obj)) {
    obj.set({ lockRotation: true })
    obj.setControlsVisibility({ mtr: false })
  }
  if (obj.data?.type === 'instance') {
    obj.set({ borderColor: COMPONENT_COLOR, cornerStrokeColor: COMPONENT_COLOR })
  }
}

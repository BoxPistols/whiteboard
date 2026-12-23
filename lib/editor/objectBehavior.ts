import { fabric } from 'fabric'
import { ENDPOINT_MOVE_EVENT } from '../canvas/events'
import { findConnection, showConnection } from '../connectors/connecting'
import { setConnectorEnd } from '../connectors/connectors'
import { isFrame } from '../frames/frames'
import {
  getLinearEndpoints,
  isArrowObject,
  isLinearObject,
  setLinearEndpoints,
  snapToAngle,
  type Point2D,
} from '../geometry/linear'
import { findHandle, HANDLE_SIZE, isRoomy, placeHandle, placeLineHandle } from './handles'
import { COMPONENT_COLOR, HANDLE_FILL, SELECTION_COLOR } from './uiColors'

const LINE_ANGLE_STEP = 45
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

// 線/矢印の端点ハンドル。動かした端だけが追従し、線幅と矢じりは変わらない。
// 図形の上に置くとつながる（⌘/Ctrl を押している間はつながない）
const createEndpointControl = (index: 0 | 1): fabric.Control =>
  new fabric.Control({
    x: index === 0 ? -0.5 : 0.5,
    actionName: 'moveEndpoint',
    cursorStyle: 'crosshair',
    positionHandler(this: fabric.Control, _dim, _matrix, obj) {
      const { x, y } = placeLineHandle(obj, this)
      return new fabric.Point(x, y)
    },
    actionHandler: (event, transform, x, y) => {
      const e = event as MouseEvent
      const obj = transform.target
      const which = index === 0 ? 'start' : 'end'
      const other = index === 0 ? 'end' : 'start'
      const fixed = getLinearEndpoints(obj)[index === 0 ? 1 : 0]
      const point = e.shiftKey ? snapToAngle(fixed, { x, y }, LINE_ANGLE_STEP) : { x, y }
      if (obj.canvas) {
        const canvas = obj.canvas as fabric.Canvas
        const found = e.metaKey || e.ctrlKey ? null : findConnection(canvas, point, obj)
        // 両端を同じ図形にはつながない
        const connection = found?.end.id === obj.data?.connect?.[other]?.id ? null : found
        setConnectorEnd(obj, which, connection?.end)
        showConnection(canvas, connection)
      }
      setLinearEndpoints(obj, index === 0 ? point : fixed, index === 0 ? fixed : point)
      obj.canvas?.fire(ENDPOINT_MOVE_EVENT, { target: obj })
      return true
    },
  })

const LINE_CONTROLS = { start: createEndpointControl(0), end: createEndpointControl(1) }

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

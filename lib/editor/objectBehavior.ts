import { fabric } from 'fabric'
import {
  getLinearEndpoints,
  isArrowObject,
  isLinearObject,
  setLinearEndpoints,
} from '../geometry/linear'

const SELECTION_COLOR = '#0d99ff'
const COMPONENT_COLOR = '#9747ff'
const HANDLE_FILL = '#ffffff'
const HANDLE_SIZE = 9
const ENDPOINT_SNAP_DEGREES = 45
// 斜めの線は外接矩形ではなく線そのものをクリックで拾うための許容幅
export const LINE_HIT_TOLERANCE = 8

const NON_DISTORTING_CONTROLS = { ml: false, mr: false, mt: false, mb: false }

const { drawControls } = fabric.Object.prototype

// 選択枠・ハンドルの見た目（シリアライズ対象外の既定値）
export const applySelectionStyle = (): void => {
  Object.assign(fabric.Object.prototype, {
    transparentCorners: false,
    cornerColor: HANDLE_FILL,
    cornerStrokeColor: SELECTION_COLOR,
    borderColor: SELECTION_COLOR,
    cornerSize: HANDLE_SIZE,
    lockScalingFlip: true,
    // レイヤーから選んだグループ内の要素は、枠だけ示してパネルで調整する
    // （fabric 5 はグループ内の要素のハンドルをつかめないため、出すと誤解を招く）
    drawControls(this: fabric.Object, ...args: Parameters<typeof drawControls>) {
      return this.group?.type === 'group' ? this : drawControls.apply(this, args)
    },
  })
}

// 線/矢印の端点ハンドル。動かした端だけが追従し、線幅と矢じりは変わらない
const createEndpointControl = (index: 0 | 1): fabric.Control =>
  new fabric.Control({
    actionName: 'moveEndpoint',
    cursorStyle: 'crosshair',
    positionHandler: (_dim, _matrix, obj) => {
      const point = getLinearEndpoints(obj)[index]
      const vpt = obj.canvas?.viewportTransform ?? [1, 0, 0, 1, 0, 0]
      return fabric.util.transformPoint(new fabric.Point(point.x, point.y), vpt)
    },
    actionHandler: (e, transform, x, y) => {
      const obj = transform.target
      const points = getLinearEndpoints(obj)
      const fixed = points[index === 0 ? 1 : 0]
      let moved = { x, y }
      if ((e as MouseEvent).shiftKey) {
        const step = (ENDPOINT_SNAP_DEGREES * Math.PI) / 180
        const angle = Math.round(Math.atan2(y - fixed.y, x - fixed.x) / step) * step
        const length = Math.hypot(x - fixed.x, y - fixed.y)
        moved = {
          x: fixed.x + Math.cos(angle) * length,
          y: fixed.y + Math.sin(angle) * length,
        }
      }
      setLinearEndpoints(obj, index === 0 ? moved : fixed, index === 0 ? fixed : moved)
      return true
    },
  })

// 種別ごとの操作方法を設定する。controls は保存されないため canvas へ追加されるたびに呼ぶ
export const applyObjectBehavior = (obj: fabric.Object): void => {
  if (isLinearObject(obj)) {
    // 旧データで失われた矢印の種別を復元する
    if (isArrowObject(obj) && obj.data) obj.data.type = 'arrow'
    obj.controls = { start: createEndpointControl(0), end: createEndpointControl(1) }
    obj.hasBorders = false
    obj.perPixelTargetFind = true
    return
  }
  if (obj.type === 'i-text' || obj.type === 'text') {
    obj.setControlsVisibility(NON_DISTORTING_CONTROLS)
    return
  }
  if (obj.data?.type === 'instance') {
    obj.set({ borderColor: COMPONENT_COLOR, cornerStrokeColor: COMPONENT_COLOR })
  }
}

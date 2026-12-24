import { fabric } from 'fabric'
import { ENDPOINT_MOVE_EVENT } from '../canvas/events'
import { findConnection, readConnection } from '../connectors/connecting'
import { getLinearEndpoints } from '../geometry/linear'
import { placeLineHandle } from './handles'
import { pullLineEnd, type FixedEnd } from './lineEnd'
import { createPointSnapper } from './pointSnap'

// 動かし始めたときの、反対側の端
const fixedEnds = new WeakMap<fabric.Transform, FixedEnd>()

const readFixedEnd = (canvas: fabric.Canvas, obj: fabric.Object, index: 0 | 1): FixedEnd => {
  const point = getLinearEndpoints(obj)[index]
  return {
    point,
    connection: readConnection(canvas, obj.data?.connect?.[index === 0 ? 'start' : 'end']),
    under: findConnection(canvas, point, obj)?.target ?? null,
    snap: createPointSnapper(canvas, [obj]),
  }
}

// 線/矢印の端点ハンドル。動かした端だけが追従し、線幅と矢じりは変わらない。
// 図形の上に置くとつながる（⌘/Ctrl を押している間はつながない）
export const createLineEndControl = (index: 0 | 1): fabric.Control =>
  new fabric.Control({
    x: index === 0 ? -0.5 : 0.5,
    actionName: 'moveEndpoint',
    cursorStyle: 'crosshair',
    positionHandler(this: fabric.Control, _dim, _matrix, obj) {
      const { x, y } = placeLineHandle(obj, this)
      return new fabric.Point(x, y)
    },
    actionHandler: (event, transform, x, y) => {
      const obj = transform.target
      const canvas = obj.canvas as fabric.Canvas
      const fixed = fixedEnds.get(transform) ?? readFixedEnd(canvas, obj, index === 0 ? 1 : 0)
      fixedEnds.set(transform, fixed)
      pullLineEnd(canvas, obj, {
        which: index === 0 ? 'start' : 'end',
        fixed,
        e: event as MouseEvent,
        pointer: { x, y },
      })
      canvas.fire(ENDPOINT_MOVE_EVENT, { target: obj })
      return true
    },
  })

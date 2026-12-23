import { fabric } from 'fabric'
import { ENDPOINT_MOVE_EVENT } from '../canvas/events'
import {
  findConnection,
  readConnection,
  settleConnections,
  showConnection,
  type Connection,
} from '../connectors/connecting'
import { setConnectorEnd } from '../connectors/connectors'
import {
  getLinearEndpoints,
  setLinearEndpoints,
  snapToAngle,
  type Point2D,
} from '../geometry/linear'
import { placeLineHandle } from './handles'

const LINE_ANGLE_STEP = 45

// 端を動かし始めたときの、反対側の端の位置とつながり。
// 動かしている間に外れても、離れれば元の相手につなぎ直せるように控える
interface FixedEnd {
  point: Point2D
  connection: Connection | null
}

const fixedEnds = new WeakMap<fabric.Transform, FixedEnd>()

const readFixedEnd = (canvas: fabric.Canvas, obj: fabric.Object, index: 0 | 1): FixedEnd => ({
  point: getLinearEndpoints(obj)[index],
  connection: readConnection(canvas, obj.data?.connect?.[index === 0 ? 'start' : 'end']),
})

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
      const e = event as MouseEvent
      const obj = transform.target
      const canvas = obj.canvas as fabric.Canvas
      const fixed = fixedEnds.get(transform) ?? readFixedEnd(canvas, obj, index === 0 ? 1 : 0)
      fixedEnds.set(transform, fixed)
      const point = e.shiftKey ? snapToAngle(fixed.point, { x, y }, LINE_ANGLE_STEP) : { x, y }
      const { start: moved, end: other } = settleConnections({
        start: findConnection(canvas, point, obj),
        end: fixed.connection,
      })
      const connection = e.metaKey || e.ctrlKey ? null : moved
      const [which, opposite] =
        index === 0 ? (['start', 'end'] as const) : (['end', 'start'] as const)
      setConnectorEnd(obj, which, connection?.end)
      if (fixed.connection) setConnectorEnd(obj, opposite, other?.end)
      showConnection(canvas, connection)
      setLinearEndpoints(obj, index === 0 ? point : fixed.point, index === 0 ? fixed.point : point)
      canvas.fire(ENDPOINT_MOVE_EVENT, { target: obj })
      return true
    },
  })

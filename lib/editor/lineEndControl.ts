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
import { stretchLine } from '../connectors/elbowConnector'
import { isMetaOrCtrlHeld } from '../dom/platform'
import { boxOfPoints } from '../geometry/absolute'
import { getLinearEndpoints, type Point2D } from '../geometry/linear'
import { placeLineHandle } from './handles'
import { createPointSnapper, getLineEnd, snapLineEnd, type PointSnapper } from './pointSnap'
import { showSnapGuides } from './snapGuides'

// 端を動かし始めたときの、反対側の端の位置とつながり。
// 動かしている間に外れても、離れれば元の相手につなぎ直せるように控える
interface FixedEnd {
  point: Point2D
  connection: Connection | null
  // つながっていなくても、載っている要素。同じ要素の中では、動かす端もつながない
  under: fabric.Object | null
  snap: PointSnapper
}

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
      const e = event as MouseEvent
      const obj = transform.target
      const canvas = obj.canvas as fabric.Canvas
      const fixed = fixedEnds.get(transform) ?? readFixedEnd(canvas, obj, index === 0 ? 1 : 0)
      fixedEnds.set(transform, fixed)
      const end = getLineEnd(e, fixed.point, { x, y })
      const found = findConnection(canvas, end, obj)
      const { start: moved, end: other } = settleConnections({
        start: found,
        end: fixed.connection,
      })
      const isWithin = !!found && found.target === (fixed.connection?.target ?? fixed.under)
      const connection = isWithin || isMetaOrCtrlHeld(e) ? null : moved
      const [which, opposite] =
        index === 0 ? (['start', 'end'] as const) : (['end', 'start'] as const)
      setConnectorEnd(obj, which, connection?.end)
      if (fixed.connection) setConnectorEnd(obj, opposite, other?.end)
      showConnection(canvas, connection)
      const free = connection
        ? null
        : snapLineEnd(canvas, fixed.snap, { e, fixed: fixed.point, end, isWithin })
      const point = free?.point ?? end
      showSnapGuides(canvas, free && { lines: free.guidesFor(boxOfPoints([fixed.point, point])) })
      stretchLine(obj, index === 0 ? point : fixed.point, index === 0 ? fixed.point : point)
      canvas.fire(ENDPOINT_MOVE_EVENT, { target: obj })
      return true
    },
  })

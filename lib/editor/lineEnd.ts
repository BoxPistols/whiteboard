import type { fabric } from 'fabric'
import {
  findConnection,
  settleConnections,
  showConnection,
  type Connection,
} from '../connectors/connecting'
import { getAimPoint, setConnectorEnd } from '../connectors/connectors'
import type { ConnectorEnds } from '../connectors/connectorTypes'
import { stretchLine } from '../connectors/elbowConnector'
import { isMetaOrCtrlHeld } from '../dom/platform'
import { boxOfPoints } from '../geometry/absolute'
import type { Point2D } from '../geometry/linear'
import { getLineEnd, snapLineEnd, type PointSnapper } from './pointSnap'
import { showSnapGuides } from './snapGuides'

// 線の片方の端を引いている間の、反対側の端
export interface FixedEnd {
  point: Point2D
  // 引いている間に外れても、離れれば元の相手につなぎ直せるように控える
  connection: Connection | null
  // つながっていなくても、載っている要素。同じ要素の中では、引いている端もつながない
  under: fabric.Object | null
  snap: PointSnapper
}

interface PullOptions {
  which: keyof ConnectorEnds
  fixed: FixedEnd
  e: MouseEvent
  pointer: Point2D
}

// 線の片方の端を、ポインターの位置に置く。図形の上ならつなぎ、空いた所なら向きやほかの要素にそろえる
export const pullLineEnd = (
  canvas: fabric.Canvas,
  line: fabric.Object,
  { which, fixed, e, pointer }: PullOptions
): void => {
  const opposite = which === 'start' ? 'end' : 'start'

  // 線の向きを from から測ったときの、端の位置とつながり
  const settleFrom = (from: Point2D) => {
    const end = getLineEnd(e, from, pointer)
    const found = findConnection(canvas, end, line)
    const isWithin = !!found && found.target === (fixed.connection?.target ?? fixed.under)
    const { start: moved, end: kept } = settleConnections({ start: found, end: fixed.connection })
    const connection = isWithin || isMetaOrCtrlHeld(e) ? null : moved
    return { from, end, isWithin, connection, kept }
  }

  const pulled = settleFrom(fixed.point)
  // 反対の端だけが図形につながる線は、図形から出る所が fixed.point とは限らないため、見えている線の向きで
  // 測り直す。測り直した端が図形の中に入るときは、図形から出る線にならないため、元のままにする
  const aimed =
    pulled.kept && !pulled.connection
      ? settleFrom(getAimPoint(line, opposite, pulled.kept))
      : pulled
  const { from, end, isWithin, connection, kept } = aimed.kept ? aimed : pulled

  setConnectorEnd(line, which, connection?.end)
  if (fixed.connection) setConnectorEnd(line, opposite, kept?.end)
  showConnection(canvas, connection)
  const free = connection
    ? null
    : snapLineEnd(canvas, fixed.snap, { e, fixed: from, end, isWithin })
  const point = free?.point ?? end
  showSnapGuides(canvas, free && { lines: free.guidesFor(boxOfPoints([from, point])) })
  if (which === 'start') stretchLine(line, point, fixed.point)
  else stretchLine(line, fixed.point, point)
}

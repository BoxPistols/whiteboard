import type { fabric } from 'fabric'
import type { ConnectorEnd } from '../connectors/connectorTypes'
import {
  canConnectTo,
  indexTargets,
  rerouteConnector,
  setConnectorEnd,
} from '../connectors/connectors'
import { getDrawStyle } from '../editor/drawing'
import { getSelectedRoots } from '../editor/objectGraph'
import { sortBySelectionOrder } from '../editor/selectionOrder'
import { createLinear } from '../editor/shapeFactory'
import { getSceneCenter } from '../geometry/absolute'
import type { Command } from './commandTypes'

// 中心どうしがこれより近いと、矢印が短すぎて見えない
const MIN_DISTANCE = 20

const isApart = (a: fabric.Object, b: fabric.Object): boolean => {
  const [p, q] = [getSceneCenter(a), getSceneCenter(b)]
  return Math.hypot(p.x - q.x, p.y - q.y) >= MIN_DISTANCE
}

const getPair = (canvas: fabric.Canvas): [fabric.Object, fabric.Object] | null => {
  const roots = getSelectedRoots(canvas)
  if (roots.length !== 2 || !roots.every(canConnectTo)) return null
  const [a, b] = roots
  return isApart(a, b) ? [a, b] : null
}

// つなぐ場所は決めず、相手へ向かう所に自動でつながるようにする
const endAt = ({ data }: fabric.Object): ConnectorEnd | undefined =>
  data?.id ? { id: data.id } : undefined

// 選んだ2つを、先に選んだ方から後の方へ矢印でつなぐ
export const connectCommand: Command = {
  isEnabled: ({ canvas }) => !!getPair(canvas),
  run: ({ canvas, state }) => {
    const pair = getPair(canvas)
    if (!pair) return
    const [from, to] = sortBySelectionOrder(canvas, pair)
    const arrow = createLinear('arrow', getSceneCenter(from), getSceneCenter(to), getDrawStyle())
    setConnectorEnd(arrow, 'start', endAt(from))
    setConnectorEnd(arrow, 'end', endAt(to))
    rerouteConnector(arrow, indexTargets(canvas))
    state.insertObjects([arrow])
  },
}

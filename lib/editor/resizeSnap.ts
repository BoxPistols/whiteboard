import type { fabric } from 'fabric'
import { getSceneBox, type SceneBox } from '../geometry/absolute'
import type { Point2D } from '../geometry/linear'
import type { Size } from '../geometry/resize'
import { keepAligned, SNAP_THRESHOLD_PX, snapEdges, type EdgeSnap } from '../snapping'
import { snapSize, type SizeSnap } from '../sizeSnap'
import { useCanvasStore } from '../store'
import { selectedObjectsOf } from './objectProps'
import { canSnapToObjects, isGridSnapOn } from './pointSnap'
import { showSnapGuides } from './snapGuides'
import { createSnapTargets } from './snapTargets'

type Side = keyof Size
type SceneAxis = 'x' | 'y'

interface ResizeStep {
  transform: fabric.Transform
  // 変形しても動かさない点
  anchor: Point2D
  // 変えようとしている大きさ
  sizes: Partial<Size>
  // 幅と高さの比を保つか
  isUniform: boolean
}

export interface ResizeSnap {
  sizes: Partial<Size>
  // 大きさを変え終えた要素に合わせて、そろった位置の案内を出す
  showGuides: () => void
}

// 動いている辺。画面の横（x）と縦（y）のどちらに、どちら向きに動くか
interface MovingEdge {
  side: Side
  size: number
  axis: SceneAxis
  sign: number
  // 大きさが 1 変わったときに、辺が動く量（中心から変えるときは半分）
  rate: number
  pos: number
}

const RIGHT_ANGLE = 90
const ANGLE_TOLERANCE = 0.01
const MIN_SIZE = 1
// 寸法の印を、つまみに重ならないように離す距離（画面上の px）
const SIZE_GUIDE_MARGIN_PX = 10

const isUprightAngle = (angle: number): boolean => {
  const rest = Math.abs(angle % RIGHT_ANGLE)
  return Math.min(rest, RIGHT_ANGLE - rest) < ANGLE_TOLERANCE
}

// 中心から変えているときの、つかんでいる側の向き
type SignedTransform = Omit<fabric.Transform, 'originX' | 'originY'> & {
  originX: string
  originY: string
  signX?: number
  signY?: number
}

const directionOf = (origin: string, sign: number | undefined): number =>
  origin === 'left' || origin === 'top' ? 1 : origin === 'center' ? sign || 1 : -1

const findMovingEdges = (angle: number, step: ResizeStep): MovingEdge[] => {
  const { anchor, sizes } = step
  const { originX, originY, signX, signY } = step.transform as SignedTransform
  const isTurned = Math.round(angle / RIGHT_ANGLE) % 2 !== 0
  const rad = (Math.round(angle / RIGHT_ANGLE) * RIGHT_ANGLE * Math.PI) / 180
  const [cos, sin] = [Math.round(Math.cos(rad)), Math.round(Math.sin(rad))]
  const edgeOf = (side: Side): MovingEdge[] => {
    const size = sizes[side]
    if (size === undefined) return []
    const isWidth = side === 'width'
    const origin: string = isWidth ? originX : originY
    const direction = directionOf(origin, isWidth ? signX : signY)
    const axis: SceneAxis = isWidth === isTurned ? 'y' : 'x'
    const sign = direction * (isTurned ? (isWidth ? sin : -sin) : cos)
    const rate = origin === 'center' ? 0.5 : 1
    return [{ side, size, axis, sign, rate, pos: anchor[axis] + sign * size * rate }]
  }
  return [...edgeOf('width'), ...edgeOf('height')]
}

// 辺を動かす量。相手にそろえたときは、その案内も持つ
interface Pull {
  edge: MovingEdge
  delta: number
  snap?: EdgeSnap
  match?: SizeSnap
}

const applyPulls = (sizes: Partial<Size>, pulls: Pull[], isUniform: boolean): Partial<Size> => {
  const resized = ({ edge, delta }: Pull) => edge.size + (edge.sign * delta) / edge.rate
  if (!isUniform) {
    return pulls.reduce((next, pull) => ({ ...next, [pull.edge.side]: resized(pull) }), sizes)
  }
  // 比を保つときは、近い方の辺だけをそろえ、もう片方は同じ倍率にする
  const [nearest] = [...pulls].sort((a, b) => Math.abs(a.delta) - Math.abs(b.delta))
  if (!nearest) return sizes
  const factor = resized(nearest) / nearest.edge.size
  return {
    ...(sizes.width !== undefined && { width: sizes.width * factor }),
    ...(sizes.height !== undefined && { height: sizes.height * factor }),
  }
}

const toGrid = (pos: number): number => {
  const { gridSize } = useCanvasStore.getState()
  return Math.round(pos / gridSize) * gridSize
}

// 大きさを変えているとき、動いている辺をほかの要素の辺・中央にそろえる関数を作る。
// 近くの要素と同じ幅・高さになる所でも吸い付く。グリッドへの吸着がオンなら、格子だけに合わせる。
// 斜めに回っている要素は、縦横にそろう辺が無いため対象にしない
export const createResizeSnapper = (canvas: fabric.Canvas, target: fabric.Object) => {
  const angle = target.angle ?? 0
  const getBoxes = createSnapTargets(canvas, [target, ...selectedObjectsOf(target)])

  const pullTo = (edge: MovingEdge, box: SceneBox): Pull | null => {
    const threshold = SNAP_THRESHOLD_PX / canvas.getZoom()
    const { axis, pos, rate, sign } = edge
    const boxes = getBoxes()
    const snap = snapEdges(axis === 'x' ? [pos] : [], axis === 'y' ? [pos] : [], boxes, threshold)
    const isAligned = snap.hasX || snap.hasY
    const delta = axis === 'x' ? snap.dx : snap.dy
    const match = snapSize(box, boxes, axis === 'x' ? 'h' : 'v', edge.size, threshold / rate)
    const pull = match && match.delta * rate * sign
    if (match && pull !== null && (!isAligned || Math.abs(pull) < Math.abs(delta))) {
      return { edge, delta: pull, match }
    }
    return isAligned ? { edge, delta, snap } : null
  }

  return (e: Event, step: ResizeStep): ResizeSnap => {
    const none = { sizes: step.sizes, showGuides: () => showSnapGuides(canvas, null) }
    if (!isUprightAngle(angle)) return none
    const edges = findMovingEdges(angle, step)
    const isGrid = isGridSnapOn()
    if (!isGrid && !canSnapToObjects(canvas, e)) return none
    const pulls = isGrid
      ? edges.map((edge): Pull => ({ edge, delta: toGrid(edge.pos) - edge.pos }))
      : edges.flatMap((edge) => pullTo(edge, getSceneBox(target)) ?? [])
    const sizes = applyPulls(step.sizes, pulls, step.isUniform)
    if (Object.values(sizes).some((size) => size !== undefined && size < MIN_SIZE)) return none
    return {
      sizes,
      showGuides: () => {
        const box = getSceneBox(target)
        const margin = SIZE_GUIDE_MARGIN_PX / canvas.getZoom()
        showSnapGuides(canvas, {
          lines: keepAligned(
            pulls.flatMap(({ snap }) => snap?.guidesFor(box) ?? []),
            box
          ),
          gaps: pulls.flatMap(({ match }) => match?.guidesFor(box, margin) ?? []),
        })
      },
    }
  }
}

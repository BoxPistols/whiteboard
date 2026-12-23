import { boxContainsPoint, boxesOverlap, unionBoxes, type SceneBox } from '../geometry/absolute'
import type { Point2D } from '../geometry/linear'

// 縦と横だけで折れる線（かぎ形）の道筋を決める。純粋関数として fabric から切り離している。

export type Direction = 'right' | 'bottom' | 'left' | 'top'

export const DIRECTIONS: Direction[] = ['right', 'bottom', 'left', 'top']
export const VECTORS: Record<Direction, Point2D> = {
  right: { x: 1, y: 0 },
  bottom: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  top: { x: 0, y: -1 },
}

// 図形からこれだけ離れた所を通す
const MARGIN = 20

// 両端（と、つながった図形）の範囲 boxes から、道筋が届く範囲。これより外の要素は、横切ることが無い
export const reachOf = (boxes: SceneBox[]): SceneBox => {
  const { left, top, width, height } = unionBoxes(boxes)
  return {
    left: left - MARGIN,
    top: top - MARGIN,
    width: width + MARGIN * 2,
    height: height + MARGIN * 2,
  }
}

// 線の端の位置と、そこから出ていく向き
export interface ElbowEnd {
  point: Point2D
  direction: Direction
}

// 端につながった図形の範囲。よける必要が無ければ null
export type Obstacle = SceneBox | null

interface Edges {
  left: number
  top: number
  right: number
  bottom: number
}

// 曲がるのを1回減らすためなら、これだけ遠回りしてよい
const BEND_COST = 60
// 2つの図形の間では、真ん中で曲がる道筋を選ぶ
const MIDDLE_BONUS = 1
const EPSILON = 0.001

const toEdges = ({ left, top, width, height }: SceneBox): Edges => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
})

const edgesAt = ({ x, y }: Point2D): Edges => ({ left: x, top: y, right: x, bottom: y })

// 2つの範囲の間（離れていなければ null）
const gapBetween = (
  a: Edges,
  b: Edges,
  low: 'left' | 'top',
  high: 'right' | 'bottom'
): [number, number] | null => {
  if (a[high] <= b[low]) return [a[high], b[low]]
  return b[high] <= a[low] ? [b[high], a[low]] : null
}

const inflate = ({ left, top, right, bottom }: Edges): Edges => ({
  left: left - MARGIN,
  top: top - MARGIN,
  right: right + MARGIN,
  bottom: bottom + MARGIN,
})

const isBeside = (a: Edges, b: Edges, low: 'left' | 'top', high: 'right' | 'bottom'): boolean =>
  a[low] - MARGIN < b[high] + MARGIN && b[low] - MARGIN < a[high] + MARGIN

// 線を通さない範囲。間が狭いときは、間の真ん中を通れるように狭める。
// 斜めに離れているときに狭めすぎると、線が図形の縁に貼り付くため、余裕があるときだけにする
const keepOutOf = (own: Edges, other: Edges): Edges => {
  const area = inflate(own)
  const shrink = (low: 'left' | 'top', high: 'right' | 'bottom', isFacing: boolean) => {
    const gap = gapBetween(own, other, low, high)
    const width = gap ? gap[1] - gap[0] : Infinity
    if (!gap || width >= MARGIN * 2 || (!isFacing && width < MARGIN)) return
    const middle = (gap[0] + gap[1]) / 2
    if (own[high] <= other[low]) area[high] = middle
    else area[low] = middle
  }
  shrink('left', 'right', isBeside(own, other, 'top', 'bottom'))
  shrink('top', 'bottom', isBeside(own, other, 'left', 'right'))
  return area
}

const crosses = (a: Point2D, b: Point2D, { left, top, right, bottom }: Edges): boolean =>
  Math.min(a.x, b.x) < right - EPSILON &&
  Math.max(a.x, b.x) > left + EPSILON &&
  Math.min(a.y, b.y) < bottom - EPSILON &&
  Math.max(a.y, b.y) > top + EPSILON

export const lineCrossesBox = (points: Point2D[], box: SceneBox): boolean =>
  points.some((p, i) => i > 0 && crosses(points[i - 1], p, toEdges(box)))

// 端から、図形を離れて曲がれるようになる所まで進んだ点
const leave = ({ point, direction }: ElbowEnd, area: Edges | null, free: number): Point2D => {
  const { x, y } = VECTORS[direction]
  if (!area) return { x: point.x + x * free, y: point.y + y * free }
  return x === 0
    ? { x: point.x, y: area[direction as 'top'] }
    : { x: area[direction as 'left'], y: point.y }
}

const uniqueSorted = (values: number[]): number[] =>
  [...values]
    .sort((a, b) => a - b)
    .filter((value, i, all) => i === 0 || value - all[i - 1] > EPSILON)

const indexOf = (values: number[], value: number): number =>
  values.findIndex((v) => Math.abs(v - value) <= EPSILON)

interface Grid {
  xs: number[]
  ys: number[]
  middleX: number
  middleY: number
  areas: Edges[]
}

interface Step {
  cost: number
  // ここを通るときの、終点までの費用の見込み。安いものから調べる
  total: number
  ix: number
  iy: number
  heading: number
  previous: Step | null
}

const isOpposite = (a: number, b: number): boolean => (a + 2) % DIRECTIONS.length === b

// 格子の線の上を、短く、曲がりが少なくなるように from から to までたどる
const search = (
  { xs, ys, middleX, middleY, areas }: Grid,
  from: Point2D,
  heading: Direction,
  to: Point2D,
  arrival: Direction
): Point2D[] | null => {
  const target = { ix: indexOf(xs, to.x), iy: indexOf(ys, to.y) }
  const last = DIRECTIONS.indexOf(arrival)
  const done = new Set<number>()
  const restFrom = (ix: number, iy: number) => Math.abs(to.x - xs[ix]) + Math.abs(to.y - ys[iy])
  const queue: Step[] = [
    {
      cost: 0,
      total: 0,
      ix: indexOf(xs, from.x),
      iy: indexOf(ys, from.y),
      heading: DIRECTIONS.indexOf(heading),
      previous: null,
    },
  ]
  const keyOf = (s: Step) => (s.iy * xs.length + s.ix) * (DIRECTIONS.length + 1) + s.heading
  // 目的地に着いた後、決まった向きに曲がるまでを1つの歩みとして数える
  const ARRIVED = DIRECTIONS.length
  while (queue.length > 0) {
    let nearest = 0
    for (let i = 1; i < queue.length; i += 1) {
      if (queue[i].total < queue[nearest].total - EPSILON) nearest = i
    }
    const [step] = queue.splice(nearest, 1)
    if (step.heading === ARRIVED) {
      const points: Point2D[] = []
      for (let at = step.previous; at; at = at.previous)
        points.unshift({ x: xs[at.ix], y: ys[at.iy] })
      return points
    }
    if (done.has(keyOf(step))) continue
    done.add(keyOf(step))
    const at = { x: xs[step.ix], y: ys[step.iy] }
    if (step.ix === target.ix && step.iy === target.iy && !isOpposite(step.heading, last)) {
      const cost = step.cost + (step.heading === last ? 0 : BEND_COST)
      queue.push({ ...step, cost, total: cost, heading: ARRIVED, previous: step })
    }
    DIRECTIONS.forEach((direction, next) => {
      if (isOpposite(step.heading, next)) return
      const vector = VECTORS[direction]
      const [ix, iy] = [step.ix + vector.x, step.iy + vector.y]
      if (ix < 0 || iy < 0 || ix >= xs.length || iy >= ys.length) return
      const point = { x: xs[ix], y: ys[iy] }
      if (areas.some((area) => crosses(at, point, area))) return
      const isMiddle = vector.x === 0 ? at.x === middleX : at.y === middleY
      const bend = next === step.heading ? 0 : BEND_COST - (isMiddle ? MIDDLE_BONUS : 0)
      const cost = step.cost + Math.abs(point.x - at.x) + Math.abs(point.y - at.y) + bend
      const total = cost + restFrom(ix, iy)
      const moved = { cost, total, ix, iy, heading: next, previous: step }
      if (!done.has(keyOf(moved))) queue.push(moved)
    })
  }
  return null
}

const isSamePoint = (a: Point2D, b: Point2D): boolean =>
  Math.abs(a.x - b.x) <= EPSILON && Math.abs(a.y - b.y) <= EPSILON

// 重なった点と、まっすぐ通り過ぎるだけの点を除く
const simplify = (points: Point2D[]): Point2D[] => {
  const distinct = points.filter((p, i) => i === 0 || !isSamePoint(p, points[i - 1]))
  if (distinct.length < 2) return [points[0], points[points.length - 1]]
  return distinct.filter((p, i) => {
    const [before, after] = [distinct[i - 1], distinct[i + 1]]
    if (!before || !after) return true
    const isStraight = (key: 'x' | 'y') =>
      Math.abs(before[key] - p[key]) <= EPSILON && Math.abs(after[key] - p[key]) <= EPSILON
    return !isStraight('x') && !isStraight('y')
  })
}

export const lengthOf = (points: Point2D[]): number =>
  points.reduce(
    (sum, p, i) => sum + (i > 0 ? Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y) : 0),
    0
  )

// 重なっている図形どうしや、反対の端を囲む図形は、よけて通れる所が無い
const dropBlocked = (
  start: ElbowEnd,
  end: ElbowEnd,
  startBox: Obstacle,
  endBox: Obstacle
): [Obstacle, Obstacle] => {
  const isOverlapping = !!startBox && !!endBox && boxesOverlap(startBox, endBox)
  const isPassable = (box: Obstacle, { point }: ElbowEnd) =>
    !!box && !isOverlapping && !boxContainsPoint(box, point)
  return [isPassable(startBox, end) ? startBox : null, isPassable(endBox, start) ? endBox : null]
}

// 両端の向きが決まっているときの道筋（始点と終点を含む）。つながった2つの図形は必ずよける
export const routeElbow = (
  start: ElbowEnd,
  end: ElbowEnd,
  startBox: Obstacle,
  endBox: Obstacle
): Point2D[] => findRoute(start, end, ...dropBlocked(start, end, startBox, endBox))

const findRoute = (
  start: ElbowEnd,
  end: ElbowEnd,
  startBox: Obstacle,
  endBox: Obstacle
): Point2D[] => {
  const from = startBox && toEdges(startBox)
  const to = endBox && toEdges(endBox)
  const fromArea = from && keepOutOf(from, to ?? edgesAt(end.point))
  const toArea = to && keepOutOf(to, from ?? edgesAt(start.point))
  const distance = Math.max(
    Math.abs(end.point.x - start.point.x),
    Math.abs(end.point.y - start.point.y)
  )
  const free = Math.min(MARGIN, distance / 2)
  const first = leave(start, fromArea, free)
  const last = leave(end, toArea, free)
  const areas = [fromArea, toArea].flatMap((area) => area ?? [])
  const [a, b] = [from ?? edgesAt(start.point), to ?? edgesAt(end.point)]
  const middleOf = (gap: [number, number] | null, p: number, q: number) =>
    gap ? (gap[0] + gap[1]) / 2 : (p + q) / 2
  const middleX = middleOf(gapBetween(a, b, 'left', 'right'), start.point.x, end.point.x)
  const middleY = middleOf(gapBetween(a, b, 'top', 'bottom'), start.point.y, end.point.y)
  const grid = {
    xs: uniqueSorted([first.x, last.x, middleX, ...areas.flatMap((e) => [e.left, e.right])]),
    ys: uniqueSorted([first.y, last.y, middleY, ...areas.flatMap((e) => [e.top, e.bottom])]),
    middleX,
    middleY,
    areas,
  }
  const opposite = DIRECTIONS[(DIRECTIONS.indexOf(end.direction) + 2) % DIRECTIONS.length]
  const path = search(grid, first, start.direction, last, opposite) ?? [
    first,
    { x: last.x, y: first.y },
    last,
  ]
  return simplify([start.point, ...path, end.point])
}

// ほかの要素を1つ横切るのを避けるためなら、これだけ遠回りしてよい
const CROSS_COST = 400
// つながった図形の上は、ほかに道があるかぎり通さない
const BLOCK_COST = 10_000

// 端で、出るはずの向きに進めない道筋を避けるための遠回り。図形の縁をなぞり、矢じりが横を向いてしまう
const TURNED_COST = 400

// ほかの線と重なって、どちらの線か見分けられなくなるのを避けるための遠回り
const OVERLAP_COST = 200
// これより長く重なると、1本の線に見える
const MAX_OVERLAP = 10

type Segment = [Point2D, Point2D]
const segmentsOf = (points: Point2D[]): Segment[] => points.slice(1).map((p, i) => [points[i], p])

// 同じ直線の上で重なっている長さ
const overlapOf = ([a, b]: Segment, [c, d]: Segment): number => {
  const measure = (along: 'x' | 'y', across: 'x' | 'y') => {
    if ([b, c, d].some((p) => Math.abs(p[across] - a[across]) > 1)) return 0
    const from = Math.max(Math.min(a[along], b[along]), Math.min(c[along], d[along]))
    return Math.min(Math.max(a[along], b[along]), Math.max(c[along], d[along])) - from
  }
  return Math.max(measure('x', 'y'), measure('y', 'x'))
}

const overlapsLine = (points: Point2D[], line: Point2D[]): boolean =>
  segmentsOf(points).some((own) =>
    segmentsOf(line).some((other) => overlapOf(own, other) > MAX_OVERLAP)
  )

// 端から次の点へ、出ていく向きに進んでいるか
const leavesAlong = ({ point, direction }: ElbowEnd, next: Point2D): boolean => {
  const { x, y } = VECTORS[direction]
  return (next.x - point.x) * x + (next.y - point.y) * y > EPSILON
}

// なるべく避けたいもの
export interface Surroundings {
  boxes?: SceneBox[]
  lines?: Point2D[][]
}

export interface ElbowRoute {
  start: Direction
  end: Direction
  points: Point2D[]
}

// 端の向きの組み合わせをすべて試し、短く、曲がりが少なく、ほかの要素を横切らないものを選ぶ
export const chooseElbow = (
  starts: ElbowEnd[],
  ends: ElbowEnd[],
  startBox: Obstacle,
  endBox: Obstacle,
  { boxes = [], lines = [] }: Surroundings = {}
): ElbowRoute => {
  let best: (ElbowRoute & { cost: number }) | null = null
  for (const start of starts) {
    for (const end of ends) {
      const points = routeElbow(start, end, startBox, endBox)
      const bends = points.length - 2
      const [from, to] = dropBlocked(start, end, startBox, endBox)
      // 三角形の斜めの辺のように、端が図形の範囲の内側にあることがあるため、出入りする所は数えない
      const isBlocked =
        (!!from && lineCrossesBox(points.slice(1), from)) ||
        (!!to && lineCrossesBox(points.slice(0, -1), to))
      const isTurned =
        !leavesAlong(start, points[1]) || !leavesAlong(end, points[points.length - 2])
      const base =
        lengthOf(points) +
        bends * BEND_COST +
        (isBlocked ? BLOCK_COST : 0) +
        (isTurned ? TURNED_COST : 0)
      // ほかの要素をすべて調べるのは重いため、もう負けている道筋では省く
      if (best && base >= best.cost - EPSILON) continue
      const cost =
        base +
        boxes.filter((box) => lineCrossesBox(points, box)).length * CROSS_COST +
        lines.filter((line) => overlapsLine(points, line)).length * OVERLAP_COST
      // 同じくらいなら、先に挙げた向きを選ぶ
      if (!best || cost < best.cost - EPSILON) {
        best = { start: start.direction, end: end.direction, points, cost }
      }
    }
  }
  const { cost: _cost, ...route } = best!
  return route
}

export const endsInAllDirections = (point: Point2D): ElbowEnd[] =>
  DIRECTIONS.map((direction) => ({ point, direction }))

// どこにもつながっていない線の道筋。長い方の向きから先に進む
export const routeFree = (from: Point2D, to: Point2D, boxes: SceneBox[] = []): Point2D[] => {
  const isWide = Math.abs(to.x - from.x) >= Math.abs(to.y - from.y)
  const isFlat = ({ direction }: ElbowEnd) => VECTORS[direction].y === 0
  const starts = endsInAllDirections(from)
  const ordered = [
    ...starts.filter((end) => isFlat(end) === isWide),
    ...starts.filter((end) => isFlat(end) !== isWide),
  ]
  return chooseElbow(ordered, endsInAllDirections(to), null, null, { boxes }).points
}

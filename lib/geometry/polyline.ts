import { fabric } from 'fabric'
import type { SceneBox } from './absolute'
import { distanceToSegment, type Point2D } from './linear'

type PathCommand = [string, ...number[]]

interface PathInternals {
  path: PathCommand[]
  pathOffset: Point2D
}

// 曲線を直線に分けるときの、1本の長さの目安と、1つの曲線での上限
const STEP_LENGTH = 6
const MAX_STEPS = 16

const between = (a: Point2D, b: Point2D, t: number): Point2D => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
})

// 始点・制御点・終点から、曲線の途中の点を求める
const pointOnCurve = (points: Point2D[], t: number): Point2D =>
  points.length === 1
    ? points[0]
    : pointOnCurve(
        points.slice(1).map((p, i) => between(points[i], p, t)),
        t
      )

const toPoints = (numbers: number[]): Point2D[] =>
  numbers.flatMap((x, i) => (i % 2 === 0 ? [{ x, y: numbers[i + 1] }] : []))

// パスを、折れ線の並びにする
const flatten = (path: PathCommand[]): Point2D[][] => {
  const lines: Point2D[][] = []
  path.forEach(([command, ...numbers]) => {
    const points = toPoints(numbers)
    const line = lines[lines.length - 1]
    if (command === 'M' || !line) lines.push(points)
    else if (command === 'Z') line.push(line[0])
    else {
      const curve = [line[line.length - 1], ...points]
      const length = curve.reduce(
        (sum, p, i) => sum + (i > 0 ? Math.hypot(p.x - curve[i - 1].x, p.y - curve[i - 1].y) : 0),
        0
      )
      const isStraight = points.length === 1
      const steps = isStraight ? 1 : Math.min(MAX_STEPS, Math.ceil(length / STEP_LENGTH) || 1)
      for (let i = 1; i <= steps; i += 1) line.push(pointOnCurve(curve, i / steps))
    }
  })
  return lines
}

// ペンの線は点が多いため、折れ線にした結果を控える（パスは、変えるときに新しい配列に置き換わる）
const flattened = new WeakMap<PathCommand[], Point2D[][]>()

// 描かれている線の通り道（ボードの座標）
export const getPathLines = (obj: fabric.Object): Point2D[][] => {
  const { path, pathOffset } = obj as unknown as PathInternals
  const lines = flattened.get(path) ?? flatten(path)
  flattened.set(path, lines)
  const matrix = obj.calcTransformMatrix() as number[]
  return lines.map((line) =>
    line.map((p) =>
      fabric.util.transformPoint(new fabric.Point(p.x - pathOffset.x, p.y - pathOffset.y), matrix)
    )
  )
}

export const distanceToLines = (p: Point2D, lines: Point2D[][]): number => {
  let nearest = Infinity
  lines.forEach((line) =>
    line.forEach((end, i) => {
      nearest = Math.min(nearest, distanceToSegment(p, line[Math.max(0, i - 1)], end))
    })
  )
  return nearest
}

const segmentTouchesBox = (a: Point2D, b: Point2D, box: SceneBox): boolean => {
  let from = 0
  let to = 1
  // 長方形の中にある部分だけを残していき、何も残らなければ触れていない
  const clip = (start: number, delta: number, low: number, high: number): boolean => {
    if (delta === 0) return start >= low && start <= high
    const [enter, leave] = [(low - start) / delta, (high - start) / delta].sort((s, t) => s - t)
    from = Math.max(from, enter)
    to = Math.min(to, leave)
    return from <= to
  }
  return (
    clip(a.x, b.x - a.x, box.left, box.left + box.width) &&
    clip(a.y, b.y - a.y, box.top, box.top + box.height)
  )
}

export const linesTouchBox = (lines: Point2D[][], box: SceneBox): boolean =>
  lines.some((line) => line.some((end, i) => segmentTouchesBox(line[Math.max(0, i - 1)], end, box)))

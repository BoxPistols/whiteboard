import { describe, expect, it } from 'vitest'
import {
  chooseElbow,
  DIRECTIONS,
  endsInAllDirections,
  lineCrossesBox,
  routeElbow,
  routeFree,
  VECTORS,
  type Direction,
  type ElbowEnd,
} from '../connectors/elbowRoute'
import type { SceneBox } from '../geometry/absolute'
import type { Point2D } from '../geometry/linear'

const box = (left: number, top: number, width = 100, height = 60): SceneBox => ({
  left,
  top,
  width,
  height,
})

const sideOf = (b: SceneBox, direction: Direction): ElbowEnd => {
  const middle = { x: b.left + b.width / 2, y: b.top + b.height / 2 }
  const points: Record<Direction, Point2D> = {
    left: { x: b.left, y: middle.y },
    right: { x: b.left + b.width, y: middle.y },
    top: { x: middle.x, y: b.top },
    bottom: { x: middle.x, y: b.top + b.height },
  }
  return { point: points[direction], direction }
}
const allSides = (b: SceneBox) => DIRECTIONS.map((direction) => sideOf(b, direction))

const isSquare = (points: Point2D[]) =>
  points.every((p, i) => i === 0 || p.x === points[i - 1].x || p.y === points[i - 1].y)

describe('かぎ形の線の道筋', () => {
  it('向かい合う辺の間では、真ん中で折れる', () => {
    const points = routeElbow(
      sideOf(box(0, 0), 'right'),
      sideOf(box(300, 200), 'left'),
      box(0, 0),
      box(300, 200)
    )
    expect(points).toEqual([
      { x: 100, y: 30 },
      { x: 200, y: 30 },
      { x: 200, y: 230 },
      { x: 300, y: 230 },
    ])
  })

  it('図形の間が狭いときは、間の真ん中で折れる', () => {
    const [a, b] = [box(0, 0), box(120, 100)]
    const points = routeElbow(sideOf(a, 'right'), sideOf(b, 'left'), a, b)
    expect(points[1].x).toBe(110)
    expect(points[2].x).toBe(110)
  })

  it('同じ高さで向かい合うときは、まっすぐな線になる', () => {
    const [a, b] = [box(0, 0), box(300, 0)]
    expect(routeElbow(sideOf(a, 'right'), sideOf(b, 'left'), a, b)).toHaveLength(2)
  })

  it('どの辺どうしをどの位置でつないでも、縦と横だけで折れ、つないだ図形の中を通らない', () => {
    const a = box(0, 0)
    for (const [x, y] of [
      [300, 0],
      [300, 200],
      [0, 200],
      [-300, 40],
      [-130, -90],
      [110, 30],
      [40, 70],
      [20, -300],
    ]) {
      const b = box(x, y)
      for (const start of allSides(a)) {
        for (const end of allSides(b)) {
          const points = routeElbow(start, end, a, b)
          const name = `${x},${y} ${start.direction}-${end.direction}`
          expect(isSquare(points), name).toBe(true)
          expect(lineCrossesBox(points, a), name).toBe(false)
          expect(lineCrossesBox(points, b), name).toBe(false)
          expect(points[0], name).toEqual(start.point)
          expect(points[points.length - 1], name).toEqual(end.point)
        }
      }
    }
  })

  it('横に3つ並んだ箱の3つ目から1つ目へ戻る線は、間の箱を横切らない', () => {
    const [first, middle, last] = [box(0, 0), box(200, 0), box(400, 0)]
    const { points } = chooseElbow(allSides(last), allSides(first), last, first, {
      boxes: [middle],
    })
    expect(lineCrossesBox(points, middle)).toBe(false)
    expect(points).toHaveLength(4)
  })

  it('間が狭くても、矢じりは必ず図形の方を向く', () => {
    const start = box(0, 0)
    const neighbors = [
      box(108, 68),
      box(-36, 66, 120),
      box(105, -58, 90, 50),
      box(-93, -70, 85, 110),
      box(102, -100, 110, 110),
    ]
    neighbors.forEach((target) => {
      // 矢じりの先は、図形から 4px 離れている
      const ends = allSides(target).map(({ point, direction }) => ({
        direction,
        point: {
          x: point.x + VECTORS[direction].x * 4,
          y: point.y + VECTORS[direction].y * 4,
        },
      }))
      const { points, end } = chooseElbow(allSides(start), ends, start, target)
      const [before, tip] = points.slice(-2)
      const { x, y } = VECTORS[end]
      expect((before.x - tip.x) * x + (before.y - tip.y) * y).toBeGreaterThan(0)
      expect(isSquare(points)).toBe(true)
    })
  })

  it('先に引いた線と重ならない側を通る', () => {
    const [from, to] = [box(400, 200), box(0, 0)]
    const straight = chooseElbow(allSides(from), allSides(to), from, to).points
    const { points } = chooseElbow(allSides(from), allSides(to), from, to, { lines: [straight] })
    expect(points).not.toEqual(straight)
    expect(isSquare(points)).toBe(true)
  })

  it('反対の端を囲む図形につないでも、線が引ける', () => {
    const [outer, inner] = [box(0, 0, 600, 400), box(200, 150)]
    const { points } = chooseElbow(allSides(outer), allSides(inner), outer, inner)
    expect(isSquare(points)).toBe(true)
    expect(points.length).toBeGreaterThanOrEqual(2)
  })

  it('つながっていない線は、長い方の向きから進み、少ない曲がりで着く', () => {
    expect(routeFree({ x: 0, y: 0 }, { x: 300, y: 100 })).toEqual([
      { x: 0, y: 0 },
      { x: 300, y: 0 },
      { x: 300, y: 100 },
    ])
    expect(routeFree({ x: 0, y: 0 }, { x: 0, y: 100 })).toHaveLength(2)
    expect(routeFree({ x: 5, y: 5 }, { x: 5, y: 5 })).toHaveLength(2)
  })

  it('つながっていない線も、ほかの要素を横切らない方へ曲がる', () => {
    const other = box(250, -20)
    const points = routeFree({ x: 0, y: 0 }, { x: 300, y: 200 }, [other])
    expect(lineCrossesBox(points, other)).toBe(false)
    expect(endsInAllDirections({ x: 0, y: 0 })).toHaveLength(4)
  })
})

import type { fabric } from 'fabric'
import { fitLabel, keepHeight } from '../label/shapeLabel'
import type { Point2D } from './linear'

// 高さの計算で出る、端数の違いを吸収する幅
const TOLERANCE = 0.5
// 隣り合うセルの辺が、これだけ離れていても、くっついているとみなす。枠線の太さは大きさを変えても
// 変わらないため、広げた表ほど、セルの大きさに比べてわずかな重なりができる
const JOIN_DISTANCE = 2
const JOIN_RATIO = 0.05
const MAX_TILT = 0.01

// 要素の左上の読み方と、上下への動かし方。グループの中と、ボードに直接置いた状態とで違う
export interface CellPlane {
  cornerOf: (obj: fabric.Object) => Point2D
  shift: (obj: fabric.Object, distance: number) => void
}

const IN_GROUP: CellPlane = {
  cornerOf: ({ left = 0, top = 0 }) => ({ x: left, y: top }),
  shift: (obj, distance) => obj.set({ top: (obj.top ?? 0) + distance }),
}

// セルと、文字に合わせて伸びる前の範囲。隣と重なる枠線の分は、右と下に含めない
export interface CellBox {
  obj: fabric.Object
  left: number
  top: number
  right: number
  bottom: number
}

// 傾いたセルは、上下の位置だけではそろえられないため除く。グループを組み直すと、角度に小さな端数が出る
export const isTableCell = (obj: fabric.Object): boolean =>
  obj.type === 'rect' && !!obj.data?.isCell && Math.abs(obj.angle ?? 0) < MAX_TILT

export const sum = (values: number[]): number => values.reduce((total, value) => total + value, 0)

const heightOf = (obj: fabric.Object): number => (obj.height ?? 0) * Math.abs(obj.scaleY ?? 1)

// 各行の高さ。minimums より低くはしない。縦に結合したセルに入りきらない分は、最後の行を高くする
export const measureRowHeights = (
  cells: { row: number; rowSpan: number; height: number }[],
  minimums: number[]
): number[] => {
  const heights = [...minimums]
  ;[...cells]
    .sort((a, b) => a.rowSpan - b.rowSpan)
    .forEach(({ row, rowSpan, height }) => {
      const lack = height - sum(heights.slice(row, row + rowSpan))
      if (lack > 0) heights[row + rowSpan - 1] += lack
    })
  return heights
}

const meets = (a: number, b: number, size: number): boolean =>
  Math.abs(a - b) <= Math.max(JOIN_DISTANCE, size * JOIN_RATIO)

const isJoined = (a: CellBox, b: CellBox): boolean => {
  const width = Math.min(a.right - a.left, b.right - b.left)
  const height = Math.min(a.bottom - a.top, b.bottom - b.top)
  const isBeside = meets(a.right, b.left, width) || meets(b.right, a.left, width)
  if (isBeside && (meets(a.top, b.top, height) || meets(a.bottom, b.bottom, height))) return true
  const isStacked = meets(a.bottom, b.top, height) || meets(b.bottom, a.top, height)
  return isStacked && Math.min(a.right, b.right) - Math.max(a.left, b.left) > JOIN_DISTANCE
}

// くっついているセルどうしを、1つの表とみなす。行を複製して足したり、2つの表をまとめたりしても、
// 手でほかへ動かしたセルがあっても、見たとおりの表として並べられる
const findTables = (cells: CellBox[]): CellBox[][] => {
  const rest = new Set(cells)
  const tables: CellBox[][] = []
  for (const first of rest) {
    const table = new Set([first])
    rest.delete(first)
    for (const cell of table) {
      rest.forEach((other) => {
        if (!isJoined(cell, other)) return
        table.add(other)
        rest.delete(other)
      })
    }
    tables.push([...table])
  }
  return tables
}

// 行の高さを決め直し、セルをすき間なく並べる。scale は、行の高さに掛ける倍率
const layoutTable = (table: CellBox[], { cornerOf, shift }: CellPlane, scale = 1): void => {
  const lines = table
    .flatMap(({ top, bottom }) => [top, bottom])
    .sort((a, b) => a - b)
    .filter((y, i, all) => i === 0 || y - all[i - 1] > TOLERANCE)
  const lineAt = (y: number): number => lines.filter((line) => line <= y + TOLERANCE).length - 1
  const cells = table.map(({ obj, top, bottom }) => {
    const row = lineAt(top)
    return { obj, row, rowSpan: Math.max(1, lineAt(bottom) - row), height: heightOf(obj) }
  })
  const heights = measureRowHeights(
    cells,
    lines.slice(1).map((line, i) => (line - lines[i]) * scale)
  )
  cells.forEach(({ obj, row, rowSpan }) => {
    keepHeight(obj, sum(heights.slice(row, row + rowSpan)))
    fitLabel(obj)
    shift(obj, lines[0] * scale + sum(heights.slice(0, row)) - cornerOf(obj).y)
    obj.setCoords()
    obj.dirty = true
  })
}

// 表のセルの文字が増えて伸びたら、同じ行の高さをそろえ、下の行を送る。並べ直したら true
export const alignTableRows = (objects: fabric.Object[], plane = IN_GROUP): boolean => {
  const heightBefore = (obj: fabric.Object): number => obj.data?.minHeight ?? heightOf(obj)
  const isGrown = (obj: fabric.Object): boolean => heightOf(obj) - heightBefore(obj) >= TOLERANCE
  const cells = objects.filter(isTableCell)
  if (!cells.some(isGrown)) return false
  const boxes = cells.map((obj) => {
    const { x, y } = plane.cornerOf(obj)
    const width = (obj.width ?? 0) * Math.abs(obj.scaleX ?? 1)
    return { obj, left: x, top: y, right: x + width, bottom: y + heightBefore(obj) }
  })
  findTables(boxes)
    .filter((table) => table.some(({ obj }) => isGrown(obj)))
    .forEach((table) => layoutTable(table, plane))
  return true
}

// 表の大きさを変えた後に並べ直す。cells は変える前の範囲で、scale は高さに掛けた倍率。
// 文字の入るセルは縮みきらず、枠線は太さが変わらないため、掛け算だけでは行がずれる
export const alignResizedTables = (cells: CellBox[], scale: number): void =>
  findTables(cells).forEach((table) => layoutTable(table, IN_GROUP, scale))

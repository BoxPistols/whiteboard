import type { fabric } from 'fabric'
import { fitLabel } from '../label/shapeLabel'

// 高さの計算で出る、端数の違いを吸収する幅
const TOLERANCE = 1

// セルの上端の読み方と、上下への動かし方。グループの中と、ボードに直接置いた状態とで違う
export interface RowPlane {
  topOf: (obj: fabric.Object) => number
  shift: (obj: fabric.Object, distance: number) => void
}

const IN_GROUP: RowPlane = {
  topOf: (obj) => obj.top ?? 0,
  shift: (obj, distance) => obj.set({ top: (obj.top ?? 0) + distance }),
}

const sum = (values: number[]): number => values.reduce((total, value) => total + value, 0)

const heightOf = (obj: fabric.Object): number => (obj.height ?? 0) * Math.abs(obj.scaleY ?? 1)
// 並べたときの行の高さ。文字が増えると、セルはこれより高くなる
const rowHeightOf = (obj: fabric.Object): number => obj.data?.minHeight ?? 0

// いちばん多い値。利用者が手で動かしたセルに引きずられないようにする
const mostCommon = (values: number[]): number => {
  const counts = new Map<number, number>()
  values.map(Math.round).forEach((key) => counts.set(key, (counts.get(key) ?? 0) + 1))
  const [best] = [...counts].reduce((a, b) => (b[1] > a[1] ? b : a), [0, 0])
  return values.find((value) => Math.round(value) === best) ?? 0
}

// 各行の高さ。縦に結合したセルに入りきらない分は、最後の行を高くする
export const measureRowHeights = (
  cells: { row: number; rowSpan: number; height: number }[],
  minHeight = 0
): number[] => {
  const count = Math.max(0, ...cells.map(({ row, rowSpan }) => row + rowSpan))
  const heights = new Array<number>(count).fill(minHeight)
  ;[...cells]
    .sort((a, b) => a.rowSpan - b.rowSpan)
    .forEach(({ row, rowSpan, height }) => {
      const lack = height - sum(heights.slice(row, row + rowSpan))
      if (lack > 0) heights[row + rowSpan - 1] += lack
    })
  return heights
}

const topOfRow = (heights: number[], row: number): number => sum(heights.slice(0, row))

// 貼り付けた表のセルが、文字が増えて伸びたら、同じ行の高さをそろえ、下の行を送る。
// 手で動かしたセルには触らない。並べ直したら true
export const alignTableRows = (
  objects: fabric.Object[],
  { topOf, shift }: RowPlane = IN_GROUP
): boolean => {
  const cells = objects.flatMap((obj) =>
    obj.type === 'rect' && !obj.angle && obj.data?.cell && obj.data.minHeight
      ? [{ obj, ...obj.data.cell }]
      : []
  )
  if (!cells.some(({ obj }) => heightOf(obj) - rowHeightOf(obj) >= TOLERANCE)) return false
  // 2つの表を1つのグループにまとめると、同じ番号のセルが重なる。どちらの行か分からないため並べない
  if (new Set(cells.map(({ row, col }) => `${row},${col}`)).size < cells.length) return false

  const before = Array.from(
    { length: Math.max(...cells.map(({ row, rowSpan }) => row + rowSpan)) },
    (_, row) =>
      mostCommon(
        cells.filter((c) => c.row === row && c.rowSpan === 1).map(({ obj }) => rowHeightOf(obj))
      )
  )
  // 伸びる前の上端。文字を書いたときは上端を、大きさを変えたときは中心を動かさずに伸びている
  const topsOf = (obj: fabric.Object): number[] => [
    topOf(obj) + (heightOf(obj) - rowHeightOf(obj)) / 2,
    topOf(obj),
  ]
  const start = mostCommon(cells.map(({ obj, row }) => topsOf(obj)[0] - topOfRow(before, row)))
  const placed = cells.filter(({ obj, row }) =>
    topsOf(obj).some((top) => Math.abs(top - start - topOfRow(before, row)) <= TOLERANCE)
  )
  const after = measureRowHeights(
    placed.map(({ obj, row, rowSpan }) => ({ row, rowSpan, height: heightOf(obj) }))
  )
  placed.forEach(({ obj, row, rowSpan }) => {
    const minHeight = sum(after.slice(row, row + rowSpan))
    obj.data = { ...obj.data, minHeight }
    fitLabel(obj)
    shift(obj, start + topOfRow(after, row) - topOf(obj))
    obj.setCoords()
    obj.dirty = true
  })
  return true
}

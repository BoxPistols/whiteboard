import { fabric } from 'fabric'
import { getSceneBox, moveInScene } from '../geometry/absolute'
import type { Point2D } from '../geometry/linear'
import { refitGroupInPlace } from '../geometry/resize'
import { getGroupMembers, getOpenGroup } from '../groups/groupEditing'
import { fitLabel, labelTextOptions, setLabel } from '../label/shapeLabel'
import { measureUnwrappedWidth } from '../label/smartWrap'
import type { TableCell, TableData } from './pasteTable'
import { SHAPE_FILL, SHAPE_STROKE, type Theme } from './palette'

const MIN_COLUMN_WIDTH = 80
const MAX_COLUMN_WIDTH = 240
const MIN_ROW_HEIGHT = 36
const BORDER_WIDTH = 1
// 高さの計算で出る、端数の違いを吸収する幅
const TOLERANCE = 1

const sum = (values: number[]): number => values.reduce((total, value) => total + value, 0)

const createCell = ({ text, isBold }: TableCell, width: number, theme: Theme): fabric.Rect => {
  const fill = SHAPE_FILL[theme]
  const stroke = SHAPE_STROKE[theme]
  const rect = new fabric.Rect({
    width,
    height: MIN_ROW_HEIGHT,
    fill,
    stroke,
    strokeWidth: BORDER_WIDTH,
    data: { id: crypto.randomUUID(), baseFill: fill, baseStroke: stroke, baseTheme: theme },
  })
  setLabel(rect, { text, align: 'left', ...(isBold && { bold: true }) })
  return rect
}

// 折り返さずに書いたときの、余白も含めた幅
const measureCell = (cell: TableCell, theme: Theme): number => {
  const rect = createCell({ ...cell, text: '' }, MAX_COLUMN_WIDTH, theme)
  const options = labelTextOptions(rect, rect.data?.label ?? {})
  const padding = MAX_COLUMN_WIDTH - (options.width ?? 0)
  return Math.ceil(measureUnwrappedWidth(new fabric.Textbox(cell.text, options))) + padding + 1
}

const measureColumns = ({ cols, cells }: TableData, theme: Theme): number[] => {
  const widths = new Array<number>(cols).fill(MIN_COLUMN_WIDTH)
  cells.forEach((cell) => {
    if (cell.colSpan > 1 || !cell.text) return
    widths[cell.col] = Math.max(widths[cell.col], measureCell(cell, theme))
  })
  return widths.map((width) => Math.min(width, MAX_COLUMN_WIDTH))
}

// 縦に結合したセルに入りきらない分は、最後の行を高くする
const measureRows = ({ rows, cells }: TableData, rects: fabric.Rect[]): number[] => {
  const heights = new Array<number>(rows).fill(MIN_ROW_HEIGHT)
  const order = cells.map((_, i) => i).sort((a, b) => cells[a].rowSpan - cells[b].rowSpan)
  order.forEach((i) => {
    const { row, rowSpan } = cells[i]
    const lack = (rects[i].height ?? 0) - sum(heights.slice(row, row + rowSpan))
    if (lack > 0) heights[row + rowSpan - 1] += lack
  })
  return heights
}

// 1つのセルを1つの四角にして、表の形にすき間なく並べる。隣り合う枠線は重ねて1本に見せる
export const createTable = (table: TableData, center: Point2D, theme: Theme): fabric.Group => {
  const widths = measureColumns(table, theme)
  const rects = table.cells.map((cell) =>
    createCell(cell, sum(widths.slice(cell.col, cell.col + cell.colSpan)), theme)
  )
  const heights = measureRows(table, rects)
  rects.forEach((rect, i) => {
    const { row, col, rowSpan } = table.cells[i]
    const height = sum(heights.slice(row, row + rowSpan))
    rect.set({ left: sum(widths.slice(0, col)), top: sum(heights.slice(0, row)), height })
    rect.data = { ...rect.data, minHeight: height }
  })
  const group = new fabric.Group(rects, {
    data: { id: crypto.randomUUID(), isTable: true },
  })
  group.setPositionByOrigin(new fabric.Point(center.x, center.y), 'center', 'center')
  group.setCoords()
  return group
}

const heightOf = (obj: fabric.Object): number => (obj.height ?? 0) * Math.abs(obj.scaleY ?? 1)

// セルの上端の読み方と、下への送り方。閉じたグループの中と、ボードに直接置いた状態とで違う
interface Plane {
  topOf: (obj: fabric.Object) => number
  push: (obj: fabric.Object, distance: number) => void
}

const GROUP_PLANE: Plane = {
  topOf: (obj) => obj.top ?? 0,
  push: (obj, distance) => obj.set({ top: (obj.top ?? 0) + distance }),
}
const BOARD_PLANE: Plane = {
  topOf: (obj) => getSceneBox(obj).top,
  push: (obj, distance) => moveInScene(obj, 0, distance),
}

// 文字が増えてセルが伸びたら、同じ行を同じだけ伸ばし、下の行を送る。
// 行の高さは minHeight に控えてあり、それを超えた分が伸びた高さになる
const settleCells = (objects: fabric.Object[], { topOf, push }: Plane): boolean => {
  const cells = objects.filter((o) => o.type === 'rect' && !o.angle && o.data?.minHeight)
  const grown = cells.filter((c) => heightOf(c) - (c.data?.minHeight ?? 0) >= TOLERANCE)
  grown.forEach((cell) => {
    const rowHeight = cell.data?.minHeight ?? 0
    const growth = heightOf(cell) - rowHeight
    // 同じ行のほかのセルと一緒に、もう伸ばしてある
    if (growth < TOLERANCE) return
    const bottom = topOf(cell) + rowHeight - TOLERANCE
    cells.forEach((other) => {
      const minHeight = other.data?.minHeight ?? 0
      if (topOf(other) >= bottom) push(other, growth)
      else if (topOf(other) + minHeight >= bottom) {
        other.data = { ...other.data, minHeight: minHeight + growth }
        fitLabel(other)
      }
      other.setCoords()
      other.dirty = true
    })
  })
  return grown.length > 0
}

const isTable = (obj: fabric.Object | null): obj is fabric.Group => !!obj?.data?.isTable

// 文字を書き足しても、貼り付けた表の行がそろったままになるよう、並べ直す
export const settleTables = (canvas: fabric.Canvas): boolean => {
  const isOpen = isTable(getOpenGroup(canvas))
  const isOpenChanged = isOpen && settleCells(getGroupMembers(canvas), BOARD_PLANE)
  const changed = canvas
    .getObjects()
    .filter(isTable)
    .filter((group) => settleCells(group.getObjects(), GROUP_PLANE))
  changed.forEach(refitGroupInPlace)
  return isOpenChanged || changed.length > 0
}

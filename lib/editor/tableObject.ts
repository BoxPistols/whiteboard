import { fabric } from 'fabric'
import { isInstance } from '../components/nodePaths'
import { getSceneBox, moveInScene } from '../geometry/absolute'
import type { Point2D } from '../geometry/linear'
import { refitGroupInPlace } from '../geometry/resize'
import { alignTableRows, measureRowHeights, type CellPlane } from '../geometry/tableRows'
import { isEditingInside, isInOpenGroup } from '../groups/groupEditing'
import { labelTextOptions, setLabel } from '../label/shapeLabel'
import { measureUnwrappedWidth } from '../label/smartWrap'
import { chosenColorData } from './chosenColor'
import type { TableCell, TableData } from './pasteTable'
import { SHAPE_FILL, SHAPE_STROKE, type Theme } from './palette'

const MIN_COLUMN_WIDTH = 80
const MAX_COLUMN_WIDTH = 240
const MIN_ROW_HEIGHT = 36
const BORDER_WIDTH = 1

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
    data: {
      id: crypto.randomUUID(),
      ...chosenColorData('fill', fill, theme),
      ...chosenColorData('stroke', stroke, theme),
    },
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

// 1つのセルを1つの四角にして、表の形にすき間なく並べる。隣り合う枠線は重ねて1本に見せる
export const createTable = (table: TableData, center: Point2D, theme: Theme): fabric.Group => {
  const widths = measureColumns(table, theme)
  const rects = table.cells.map((cell) =>
    createCell(cell, sum(widths.slice(cell.col, cell.col + cell.colSpan)), theme)
  )
  const heights = measureRowHeights(
    table.cells.map((cell, i) => ({ ...cell, height: rects[i].height ?? 0 })),
    new Array<number>(table.rows).fill(MIN_ROW_HEIGHT)
  )
  rects.forEach((rect, i) => {
    const { row, col, rowSpan } = table.cells[i]
    const height = sum(heights.slice(row, row + rowSpan))
    rect.set({ left: sum(widths.slice(0, col)), top: sum(heights.slice(0, row)), height })
    rect.data = { ...rect.data, minHeight: height, isCell: true }
  })
  const group = new fabric.Group(rects, {
    data: { id: crypto.randomUUID() },
  })
  group.setPositionByOrigin(new fabric.Point(center.x, center.y), 'center', 'center')
  group.setCoords()
  return group
}

const ON_BOARD: CellPlane = {
  cornerOf: (obj) => {
    const { left, top } = getSceneBox(obj)
    return { x: left, y: top }
  },
  shift: (obj, distance) => moveInScene(obj, 0, distance),
}

const settleInside = (group: fabric.Group): boolean => {
  const children = group.getObjects()
  const isInnerChanged = children
    .filter((o): o is fabric.Group => o.type === 'group' && !isInstance(o))
    .map(settleInside)
    .some(Boolean)
  if (!alignTableRows(children) && !isInnerChanged) return false
  refitGroupInPlace(group)
  return true
}

// 文字を書き足しても、貼り付けた表の行がそろったままになるよう、並べ直す。
// グループを解いてばらばらにしたセルは、もう表ではないため並べない
export const settleTables = (canvas: fabric.Canvas): boolean => {
  const objects = canvas.getObjects()
  const isOpenChanged =
    isEditingInside(canvas) &&
    alignTableRows(
      objects.filter((o) => isInOpenGroup(canvas, o)),
      ON_BOARD
    )
  const isClosedChanged = objects
    .filter((o): o is fabric.Group => o.type === 'group' && !isInstance(o))
    .map(settleInside)
    .some(Boolean)
  return isOpenChanged || isClosedChanged
}

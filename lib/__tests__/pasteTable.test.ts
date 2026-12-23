import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fabric } from 'fabric'
import { setupCanvasContext } from '@/tests/canvasContext'
import { isPlaceable, readTable } from '../editor/pasteTable'
import { pasteContent } from '../editor/systemClipboard'
import { settleTables } from '../editor/tableObject'
import { overrideNodes } from '../components/instance'
import { getSceneBox } from '../geometry/absolute'
import { resizeObjectTo } from '../geometry/resize'
import { alignTableRows } from '../geometry/tableRows'
import { openGroup } from '../groups/groupEditing'
import { fitLabel, setLabel } from '../label/shapeLabel'
import { useCanvasStore } from '../store'

const store = () => useCanvasStore.getState()

// 行ごとに、置かれるセルの文字を並べる。太字には「*」、結合したセルには大きさを付ける
const gridOf = (html: string, text = ''): string[] | null => {
  const table = readTable(html, text)
  if (!table) return null
  return Array.from({ length: table.rows }, (_, row) =>
    table.cells
      .filter((cell) => cell.row === row)
      .sort((a, b) => a.col - b.col)
      .map((cell) => {
        const span = cell.rowSpan * cell.colSpan > 1 ? `[${cell.colSpan}x${cell.rowSpan}]` : ''
        return `${cell.isBold ? '*' : ''}${cell.text}${span}`
      })
      .join('|')
  )
}

describe('HTML の表を読む', () => {
  it('見出しと、太字の行を見分ける', () => {
    expect(
      gridOf(
        '<table><tr><th>名前</th><th>役割</th></tr><tr><td><b>山田</b></td><td>設計</td></tr></table>'
      )
    ).toEqual(['*名前|*役割', '*山田|設計'])
  })

  it('Excel の太字はクラスで付き、列の幅を決めるだけの隠れた行は読まない', () => {
    const html = `<style><!-- td {font-weight:400;} .xl65 {font-weight:700;} --></style>
      <table><tr><td class=xl65>月</td><td class=xl65>額</td></tr>
      <tr><td>1月</td><td>100</td></tr>
      <tr style='display:none'><td></td><td></td></tr></table>`
    expect(gridOf(html)).toEqual(['*月|*額', '1月|100'])
  })

  it('font-weight: normal の <b> で包まれていても、太字にしない', () => {
    const html =
      '<b style="font-weight:normal"><table><tr><td><p><span style="font-weight:700">A</span></p></td><td><p>1</p></td></tr></table></b>'
    expect(gridOf(html)).toEqual(['*A|1'])
  })

  it('セルの中の改行と段落を残し、書式のための改行や空白は1つの空白にする', () => {
    const html =
      '<table><tr><td>1行目<br>2行目</td><td><p>段落</p><p>次の\n  段落&nbsp;</p></td></tr></table>'
    expect(gridOf(html)).toEqual(['1行目\n2行目|段落\n次の 段落'])
  })

  it('結合したセルは左上に文字を置いて広げ、欠けた所は空のセルで埋める', () => {
    const html = `<table><tr><td colspan=3>四半期</td></tr>
      <tr><td rowspan=2>東京</td><td>1月</td><td>100</td></tr><tr><td>2月</td></tr></table>`
    expect(gridOf(html)).toEqual(['四半期[3x1]', '東京[1x2]|1月|100', '2月|'])
  })

  it('どのセルも始まらない列は詰める', () => {
    const html =
      '<table><tr><td colspan=9>A</td><td>B</td></tr><tr><td colspan=9>C</td><td>D</td></tr></table>'
    expect(gridOf(html)).toEqual(['A|B', 'C|D'])
  })

  it.each([
    ['前後に文章がある', '<p>来週の予定です</p><table><tr><td>a</td><td>b</td></tr></table>'],
    ['表が2つある', '<table><tr><td>a</td></tr></table><table><tr><td>b</td></tr></table>'],
    ['文字が1つも無い', '<table><tr><td></td><td></td></tr></table>'],
    ['表が無い', '<p>table</p>'],
  ])('%s ときは、表として扱わない', (_label, html) => {
    expect(readTable(html, '')).toBeNull()
  })

  it('空の列（プログラムの差分の行番号など）と本文だけの表は、1列とみなす', () => {
    const html =
      '<table><tr><td data-line="1"></td><td>if (a) {</td></tr><tr><td data-line="2"></td><td>}</td></tr></table>'
    expect(isPlaceable(readTable(html, 'if (a) {\n}')!)).toBe(false)
    expect(
      gridOf('<table><tr><td>a</td><td></td></tr><tr><td>b</td><td></td></tr></table>')
    ).toEqual(['a|', 'b|'])
  })

  it('1列だけ、500 セル超は、読めても表として置かない', () => {
    const rows = (count: number, row: string) => `<table>${row.repeat(count)}</table>`
    const wide = '<tr><td>a</td><td>b</td></tr>'
    expect(isPlaceable(readTable(rows(3, '<tr><td>a</td></tr>'), '')!)).toBe(false)
    expect(isPlaceable(readTable(rows(250, wide), '')!)).toBe(true)
    expect(isPlaceable(readTable(rows(251, wide), '')!)).toBe(false)
  })
})

describe('タブ区切りの文字を読む', () => {
  it('空のセルと、囲みの中の改行・引用符を読む', () => {
    const text = '名前\tメモ\r\n山田\t"1行目\n""2行目"""\r\n\t空\r\n'
    expect(gridOf('', text)).toEqual(['名前|メモ', '山田|1行目\n"2行目"', '|空'])
  })

  it('囲みになっていない引用符は、そのまま残す', () => {
    expect(gridOf('', '"ab" c\t1\n"\t2')).toEqual(['"ab" c|1', '"|2'])
  })

  it.each([
    ['文章に混じったタブ', '予定は次のとおり\n午後\t会議\nよろしく'],
    ['字下げ', '\tif (a) {\n\t}'],
    ['番号付きの一覧', '1.\tりんご\n2.\tみかん'],
    ['記号の一覧', '・\tりんご\n・\tみかん'],
    ['1行だけの字下げ', '件名\t内容'],
    ['空の行をはさむ文章', 'a\tb\n\nc\td'],
  ])('%s は表にしない', (_label, text) => {
    expect(readTable('', text)).toBeNull()
  })
})

describe('表の貼り付け', () => {
  let canvas: fabric.Canvas
  const HTML =
    '<table><tr><th>名前</th><th>メモ</th></tr><tr><td>山田</td><td>1<br>2<br>3</td></tr></table>'
  const paste = (html: string, text = '', files: File[] = []) =>
    pasteContent(canvas, { html, text, files }, { x: 400, y: 300 })
  const tableAt = (index = 0) => canvas.getObjects()[index] as fabric.Group

  setupCanvasContext()
  beforeEach(() => {
    canvas = new fabric.Canvas(null, { width: 800, height: 600 })
    canvas.requestRenderAll = () => canvas
    useCanvasStore.setState({
      fabricCanvas: canvas,
      layers: [],
      clipboard: null,
      componentEdit: null,
      openGroupIds: [],
      notice: null,
    })
  })
  afterEach(() => useCanvasStore.setState({ fabricCanvas: null }))

  it('絵が一緒に入っていても、1つのグループの表として、押した所に置く', () => {
    paste(HTML, '', [new File([''], 'image.png', { type: 'image/png' })])
    expect(canvas.getObjects()).toHaveLength(1)
    const texts = tableAt()
      .getObjects()
      .map((o) => o.data?.label?.text)
    expect(texts).toEqual(['名前', 'メモ', '山田', '1\n2\n3'])
    const { x, y } = tableAt().getCenterPoint()
    expect([Math.round(x), Math.round(y)]).toEqual([400, 300])
    const [layer] = store().layers
    expect([layer.name, layer.expanded]).toEqual(['表', false])
  })

  it('同じ行のセルは高さがそろい、隣とすき間なく並ぶ', () => {
    paste(HTML)
    const [a, b, c, d] = tableAt().getObjects()
    expect(c.height).toBe(d.height)
    expect(b.left! - a.left!).toBeCloseTo(a.width!)
    expect(c.top! - a.top!).toBeCloseTo(a.height!)
  })

  it('もう一度貼っても重ならない', () => {
    paste(HTML)
    paste(HTML)
    expect(tableAt(1).left! - tableAt().left!).toBeCloseTo(20)
  })

  it('1列だけの表は、絵ではなく1つの文字になる', () => {
    paste('<table><tr><td>a</td></tr><tr><td>b</td></tr></table>', 'a\nb', [
      new File([''], 'image.png', { type: 'image/png' }),
    ])
    expect((canvas.getObjects()[0] as fabric.Textbox).text).toBe('a\nb')
  })

  it('セルの文字が増えると、同じ行がそろって伸び、下の行が下がる', () => {
    paste(HTML)
    const [a, b, c] = tableAt().getObjects()
    const before = a.height!
    const gap = c.top! - a.top!
    setLabel(a, { text: '1\n2\n3\n4' })
    fitLabel(a)
    expect(settleTables(canvas)).toBe(true)
    expect(a.height!).toBeGreaterThan(before)
    expect(b.height).toBe(a.height)
    expect(c.top! - a.top!).toBeCloseTo(gap + a.height! - before)
    expect(settleTables(canvas)).toBe(false)
  })

  it('幅を縮めて文字の折り返しが増えても、行がそろい、すき間なく並ぶ', () => {
    paste(
      '<table><tr><td>長い文字の入ったセル</td><td>a</td></tr><tr><td>b</td><td>c</td></tr></table>'
    )
    const [a, b, c, d] = tableAt().getObjects()
    const before = a.height!
    resizeObjectTo(tableAt(), { width: 90 })
    expect(a.height!).toBeGreaterThan(before)
    expect([b.height, b.top]).toEqual([a.height, a.top])
    expect(d.top).toBe(c.top)
    expect(c.top! - a.top!).toBeCloseTo(a.height!)
  })

  // 行ごとに、上端と高さがそろい、下の行とすき間なく並んでいるか
  const expectTiled = (rows: fabric.Object[][]) => {
    rows.forEach((row) =>
      row.forEach((cell) => {
        expect(cell.top!).toBeCloseTo(row[0].top!)
        expect(cell.height!).toBeCloseTo(row[0].height!)
      })
    )
    rows
      .slice(1)
      .forEach(([cell], i) => expect(cell.top!).toBeCloseTo(rows[i][0].top! + rows[i][0].height!))
  }
  const LONG_HTML = `<table>${'<tr><td>あいうえお</td><td>b</td></tr>'.repeat(8)}</table>`
  const rowsOf = (cells: fabric.Object[]) =>
    Array.from({ length: cells.length / 2 }, (_, i) => cells.slice(i * 2, i * 2 + 2))

  it.each([
    ['低くする', { height: 40 }],
    ['細くする', { width: 60 }],
    ['大きくする', { width: 600, height: 900 }],
    ['小さくする', { width: 60, height: 40 }],
  ])('行の多い表を%sと、行がそろい、そのあと文字を増やしても重ならない', (_label, size) => {
    paste(LONG_HTML)
    const cells = tableAt().getObjects()
    resizeObjectTo(tableAt(), size)
    expectTiled(rowsOf(cells))
    setLabel(cells[6], { text: '長い文字\n'.repeat(12) })
    expect(settleTables(canvas)).toBe(true)
    expectTiled(rowsOf(cells))
  })

  it('複製して下に足した行も、表の行として送られる', () => {
    paste(HTML)
    const [a, b, c, d] = tableAt().getObjects()
    const added = [c, d].map((cell) => {
      const copy = new fabric.Rect({ ...cell.toObject(['data']) })
      return copy.set({ top: cell.top! + cell.height! })
    })
    setLabel(a, { text: '1\n2\n3\n4' })
    expect(alignTableRows([a, b, c, d, ...added])).toBe(true)
    expectTiled([[a, b], [c, d], added])
  })

  it('離れた表や、手で動かしたセルは、別の表の文字が増えても動かさない', () => {
    paste(`<table>${'<tr><td>a</td><td>b</td></tr>'.repeat(3)}</table>`)
    const cells = tableAt().getObjects()
    const [a, b, c, d] = cells
    cells.slice(4).forEach((cell) => cell.set({ top: cell.top! + 15 }))
    const before = cells.slice(4).map((cell) => [cell.top, cell.height])
    const start = a.top!
    setLabel(a, { text: '1\n2\n3\n4' })
    settleTables(canvas)
    // グループの大きさを合わせ直すと、中の座標が同じだけずれる
    const shift = a.top! - start
    expectTiled([
      [a, b],
      [c, d],
    ])
    expect(cells.slice(4).map((cell) => [cell.top! - shift, cell.height])).toEqual(before)
  })

  it('グループを開いてセルを伸ばしても、行がそろう', () => {
    paste(HTML)
    const [a, b, c] = tableAt().getObjects()
    openGroup(canvas, tableAt())
    setLabel(a, { text: '1\n2\n3\n4' })
    fitLabel(a)
    expect(settleTables(canvas)).toBe(true)
    expect(b.height).toBe(a.height)
    expect(getSceneBox(c).top - getSceneBox(a).top).toBeCloseTo(a.height!)
  })

  it('グループを解いたセルは、ほかを動かさない', () => {
    paste(HTML)
    const cells = tableAt().getObjects()
    canvas.remove(tableAt())
    canvas.add(...cells)
    setLabel(cells[0], { text: '1\n2\n3\n4' })
    fitLabel(cells[0])
    expect(settleTables(canvas)).toBe(false)
  })

  it('部品にしても、置いた先で文字を増やすと行がそろう', () => {
    paste(HTML)
    const [a, b, c] = tableAt().getObjects()
    const group = tableAt()
    a.data = { ...a.data, nodeId: 'cell' }
    group.data = { id: 'i', type: 'instance', componentId: 'c' }
    overrideNodes(group, { cell: { text: '1\n2\n3\n4' } })
    expect(b.height).toBe(a.height)
    expect(c.top! - a.top!).toBeCloseTo(a.height!)
  })

  it('中身が大きすぎて渡せなかったものは、貼れないことを知らせる', () => {
    expect(paste('<div data-twb-clip="{&quot;id&quot;:&quot;x&quot;}">a</div>', 'a')).toBe(true)
    expect(canvas.getObjects()).toHaveLength(0)
    expect(store().notice?.text).toBe('大きすぎるため、別のタブには貼り付けられません')
  })
})

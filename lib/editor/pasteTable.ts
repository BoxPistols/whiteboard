// 表計算ソフトや Web ページ、文書からコピーした表を読み取る。
// HTML と、タブで区切った文字のどちらからでも、同じ形にそろえる

export interface TableCell {
  text: string
  isBold: boolean
  row: number
  col: number
  rowSpan: number
  colSpan: number
}

export interface TableData {
  rows: number
  cols: number
  cells: TableCell[]
}

// これより多いと、四角が並びすぎて動かしにくい
const MAX_CELLS = 500
const HIDDEN_TAGS = new Set(['STYLE', 'SCRIPT', 'TEMPLATE'])
const BLOCK_TAGS = new Set(['P', 'DIV', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6'])
const BOLD_TAGS = new Set(['B', 'STRONG', 'TH'])
const BOLD_WEIGHT = /^(bold|bolder|[6-9]\d\d)$/i
// 箇条書きの記号や番号（「1.」「・」など）だけの列は、表ではなく文章の一部とみなす
const LIST_MARK = /^([-*•‣◦・●○■□]|\(?\d+[.)）．]|[a-z][.)])$/i

// 1列だけのものや大きすぎるものは、表にせず文字のまま貼り付ける
export const isPlaceable = ({ rows, cols }: TableData): boolean =>
  cols >= 2 && rows * cols <= MAX_CELLS

const isHidden = (el: HTMLElement): boolean =>
  HIDDEN_TAGS.has(el.tagName) || el.style.display === 'none'

// 改行として意味があるのは <br> と段落の区切りだけで、HTML の中の改行や続いた空白は1つの空白になる
const readText = (cell: HTMLElement): string => {
  let text = ''
  const visit = (node: Node): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      text += (node.textContent ?? '').replace(/[ \t\r\n]+/g, ' ')
      return
    }
    if (!(node instanceof HTMLElement) || isHidden(node)) return
    if (node.tagName === 'BR') {
      text += '\n'
      return
    }
    const isBlock = BLOCK_TAGS.has(node.tagName)
    if (isBlock && text.trim() && !text.endsWith('\n')) text += '\n'
    node.childNodes.forEach(visit)
    if (isBlock && text.trim() && !text.endsWith('\n')) text += '\n'
  }
  cell.childNodes.forEach(visit)
  return text
    .replace(/\u00a0/g, ' ')
    .split('\n')
    .map((line) => line.trim())
    .join('\n')
    .trim()
}

// Excel は太字を、<style> に書いたクラスで表す
const readBoldSelectors = (doc: Document): string[] =>
  [...doc.querySelectorAll('style')].flatMap((style) =>
    [...(style.textContent ?? '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(([, names, body]) => {
      const weight = /font-weight\s*:\s*([\w]+)/i.exec(body)?.[1] ?? ''
      if (!BOLD_WEIGHT.test(weight)) return []
      return names
        .replace(/<!--/g, '')
        .split(',')
        .map((name) => name.trim())
        .filter((name) => /^[\w.#-]+$/.test(name))
    })
  )

const isBoldText = (node: Node, cell: HTMLElement, selectors: string[]): boolean => {
  let el = node.parentElement
  while (el) {
    const weight = el.style.fontWeight
    if (weight) return BOLD_WEIGHT.test(weight)
    const current = el
    if (BOLD_TAGS.has(el.tagName) || selectors.some((s) => current.matches(s))) return true
    if (el === cell) break
    el = el.parentElement
  }
  return /^(bold|[6-9]\d\d)$/i.test(cell.parentElement?.style.fontWeight ?? '')
}

// 文字がすべて太字のセルだけを太字にする（一部だけの太字は、図形の文字では表せない）
const isBoldCell = (cell: HTMLElement, selectors: string[]): boolean => {
  const walker = cell.ownerDocument.createTreeWalker(cell, NodeFilter.SHOW_TEXT)
  let hasText = false
  while (walker.nextNode()) {
    if (!walker.currentNode.textContent?.trim()) continue
    if (!isBoldText(walker.currentNode, cell, selectors)) return false
    hasText = true
  }
  return hasText
}

const readSpan = (cell: HTMLElement, name: string): number => {
  const span = Number.parseInt(cell.getAttribute(name) ?? '', 10)
  return span > 0 ? Math.min(span, MAX_CELLS) : 1
}

// 結合だけで広がり、どのセルも始まらない行や列は、幅が決まらないため詰める
const compact = (cells: TableCell[], at: 'row' | 'col', span: 'rowSpan' | 'colSpan'): number => {
  const starts = [...new Set(cells.map((c) => c[at]))].sort((a, b) => a - b)
  cells.forEach((cell) => {
    const end = cell[at] + cell[span]
    cell[span] = starts.filter((s) => s >= cell[at] && s < end).length
    cell[at] = starts.indexOf(cell[at])
  })
  return starts.length
}

const keyOf = (row: number, col: number): string => `${row},${col}`

// セルの無い所を空のセルで埋めて、欠けの無い長方形にする
const fillGaps = (table: TableData): TableData => {
  const taken = new Set<string>()
  table.cells.forEach(({ row, col, rowSpan, colSpan }) => {
    for (let r = row; r < row + rowSpan; r++) {
      for (let c = col; c < col + colSpan; c++) taken.add(keyOf(r, c))
    }
  })
  const cells = [...table.cells]
  for (let row = 0; row < table.rows; row++) {
    for (let col = 0; col < table.cols; col++) {
      if (taken.has(keyOf(row, col))) continue
      cells.push({ text: '', isBold: false, row, col, rowSpan: 1, colSpan: 1 })
    }
  }
  return { ...table, cells }
}

const readRows = (table: HTMLTableElement, selectors: string[]): TableData => {
  const rows = [...table.rows].filter((row) => !isHidden(row))
  const cells: TableCell[] = []
  const taken = new Set<string>()
  rows.forEach((tr, row) => {
    let col = 0
    ;[...tr.cells]
      .filter((cell) => !isHidden(cell))
      .forEach((cell) => {
        // 大きすぎて表にしないと決まったら、残りは数えない
        if (cells.length > MAX_CELLS) return
        while (taken.has(keyOf(row, col))) col++
        const rowSpan = Math.min(readSpan(cell, 'rowspan'), rows.length - row)
        const colSpan = readSpan(cell, 'colspan')
        if (rowSpan > 1) {
          for (let r = row + 1; r < row + rowSpan; r++) {
            for (let c = col; c < col + colSpan; c++) taken.add(keyOf(r, c))
          }
        }
        const isBold = isBoldCell(cell, selectors)
        cells.push({ text: readText(cell), isBold, row, col, rowSpan, colSpan })
        col += colSpan
      })
  })
  return {
    rows: compact(cells, 'row', 'rowSpan'),
    cols: compact(cells, 'col', 'colSpan'),
    cells,
  }
}

// 表が1つだけ入っているときに読む。前後に文章があるときは、文章としてコピーしたものとみなす
const readHtmlTable = (html: string): TableData | null => {
  if (!/<table[\s>]/i.test(html)) return null
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const tables = doc.querySelectorAll('table')
  if (tables.length !== 1) return null
  const table = readRows(tables[0], readBoldSelectors(doc))
  const written = table.cells.filter((cell) => cell.text)
  if (written.length === 0) return null
  tables[0].remove()
  if (readText(doc.body)) return null
  // プログラムの差分などは、文字の無い行番号の列と、本文の列でできた表になっている。1列の表と同じに扱う
  const isLastOnly = table.cols > 1 && written.every((cell) => cell.col === table.cols - 1)
  return isLastOnly ? { ...table, cols: 1, cells: written.map((c) => ({ ...c, col: 0 })) } : table
}

// 「"」で囲んだ中の改行やタブは、セルの中の文字として読む（表計算ソフトの書き方）
const splitTsv = (text: string): string[][] => {
  const rows: string[][] = [[]]
  let cell = ''
  let isQuoted = false
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (isQuoted) {
      if (char !== '"') cell += char
      else if (text[i + 1] === '"') cell += text[++i]
      else isQuoted = false
    } else if (char === '"' && !cell && hasClosingQuote(text, i)) {
      isQuoted = true
    } else if (char === '\t' || char === '\n') {
      rows[rows.length - 1].push(cell)
      cell = ''
      if (char === '\n') rows.push([])
    } else cell += char
  }
  rows[rows.length - 1].push(cell)
  return rows
}

// 囲みの終わりは、必ずセルの終わりに来る。それが無ければ、文の中の「"」とみなす
const hasClosingQuote = (text: string, start: number): boolean =>
  /^(?:[^"]|"")*"(?=[\t\n]|$)/.test(text.slice(start + 1))

// どの行にもタブがあり、列の数もそろっているときだけ表とみなす（文章や字下げのタブと区別する）
const readTextTable = (text: string): TableData | null => {
  if (!text.includes('\t')) return null
  const lines = splitTsv(text.replace(/\r\n?/g, '\n').replace(/\n+$/, ''))
  const widths = lines.map((line) => line.length)
  const cols = Math.max(...widths)
  const isEven = Math.min(...widths) >= Math.max(2, cols - 1)
  if (!isEven || (lines.length === 1 && cols < 3)) return null
  const heads = lines.map(([head]) => head.trim())
  if (heads.every((head) => !head) || heads.every((head) => LIST_MARK.test(head))) return null
  const cells = lines.flatMap((line, row) =>
    line.map((cell, col) => ({
      text: cell.trim(),
      isBold: false,
      row,
      col,
      rowSpan: 1,
      colSpan: 1,
    }))
  )
  return { rows: lines.length, cols, cells }
}

export const readTable = (html: string, text: string): TableData | null => {
  const table = readHtmlTable(html) ?? readTextTable(text)
  return table && isPlaceable(table) ? fillGaps(table) : table
}

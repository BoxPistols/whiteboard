import type { StateCreator } from 'zustand'
import type { fabric } from 'fabric'
import type { Layer, Tool } from '@/types'
import type { CanvasStore } from '../store'
import type { ComponentDefinition, ComponentEditSession } from '../components/componentTypes'
import type { TokensData } from '../tokens/tokenTypes'
import {
  isSameBoard,
  readBoard,
  recordBoard,
  sizeOfRecords,
  type BoardRecord,
} from '../canvas/boardRecord'
import { revealBox } from '../canvas/clearArea'
import { listen } from '../canvas/events'
import { keepOnlyImages } from '../canvas/imageRefs'
import { internalsOf } from '../canvas/internals'
import { dropGroupSessions } from '../groups/groupEditing'
import { getSelectedRoots, selectObjects } from '../editor/objectGraph'
import { pickRestoredSelection } from '../editor/restoredSelection'
import { getSceneBox } from '../geometry/absolute'
import { stopTextEditing } from '../text/writing'
import { getBoardColor } from '../editor/boardTone'

const MAX_HISTORY_LENGTH = 100
// 履歴全体のメモリ上限。これを超えたら古いスナップショットを破棄する（OOM 対策）
const MAX_HISTORY_BYTES = 30 * 1024 * 1024 // 30MB
// 上限を超えても残す件数（いまの状態と、その1つ前）。大きなページでも、直前の1回は必ず戻せる
const MIN_HISTORY_LENGTH = 2
// 続けて起きる変更（まとめて追加、スライダーの操作など）を1回分の取り消しにまとめる時間
const HISTORY_DELAY_MS = 300
// 要素を選んだままにできる道具
const SELECTING_TOOLS = new Set<Tool>(['select', 'hand'])

// Undo/Redo用の履歴スナップショット
export interface HistorySnapshot {
  board: BoardRecord
  layers: Layer[]
  components: ComponentDefinition[]
  tokensData: TokensData
  componentEdit: ComponentEditSession | null
  selectedIds: string[]
  // 記録したときのボードの色。要素の色は、これに合わせて決まっている
  boardColor: string
}

// Undo/Redo 履歴のスライス。store.ts(モノリス)からの段階的分割（fabric 依存）。
// 履歴はメモリ内のみ保持（永続化しない）。
export interface HistorySlice {
  history: HistorySnapshot[]
  historyIndex: number
  isUndoRedoAction: boolean
  saveHistory: () => void
  // 変更が落ち着いてから記録する。操作の途中の状態は記録しない
  scheduleHistory: () => void
  // 記録待ちの変更があれば、すぐに記録する
  flushHistory: () => void
  // 書きかけの文字と記録待ちの変更を、1回分の取り消しとして確定する。
  // 次の操作の前に呼ばないと、直前の変更が次の操作と一緒に取り消される
  commitEdits: () => void
  // 条件に合う直近の記録をまとめて捨てる（途中経過を1回分の取り消しにするため）
  dropRecentHistory: (isTransient: (snapshot: HistorySnapshot) => boolean) => void
  // いまの記録を、いまの状態に置き換える。読み込みや取り込みなど、利用者の操作ではない変化のときに使う
  amendHistory: () => void
  // 別のタブで変わった部品とトークンを、前の記録にも入れる。
  // 入れないと、次の取り消しで、別のタブの変更まで巻き戻る
  rebaseHistory: () => void
  clearHistory: () => void
  undo: () => void
  redo: () => void
  canUndo: () => boolean
  canRedo: () => boolean
}

let timer: ReturnType<typeof setTimeout> | null = null
let queue: Promise<void> = Promise.resolve()

const isSameLayer = (a: Layer, b: Layer): boolean => {
  if (a === b) return true
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof Layer>
  return [...keys].every((key) => a[key] === b[key])
}

// 部品の編集をやめたときなど、同じ内容のレイヤーを作り直すことがあるため、中身で比べる
const isSameLayers = (a: Layer[], b: Layer[]): boolean =>
  a.length === b.length && a.every((l, i) => isSameLayer(l, b[i]))

const isOverLimit = (history: HistorySnapshot[]): boolean =>
  history.length > MAX_HISTORY_LENGTH ||
  sizeOfRecords(history.map((h) => h.board)) > MAX_HISTORY_BYTES

const isSameLibrary = (a: HistorySnapshot, b: HistorySnapshot): boolean =>
  a.components === b.components && a.tokensData === b.tokensData

const isSameSnapshot = (a: HistorySnapshot, b: HistorySnapshot): boolean =>
  isSameLibrary(a, b) && isSameLayers(a.layers, b.layers) && isSameBoard(a.board, b.board)

const readSelectedIds = (canvas: CanvasStore['fabricCanvas']): string[] =>
  canvas && typeof canvas.getActiveObject === 'function'
    ? getSelectedRoots(canvas).flatMap((o) => o.data?.id ?? [])
    : []

// 復元した内容に合わせて選び直し、見えない所にあれば画面を動かす
const selectRestored = (
  get: () => CanvasStore,
  canvas: fabric.Canvas,
  before: { layers: Layer[]; openGroupIds: string[]; selectedIds: string[] },
  changedIds: string[]
): void => {
  const { layers: after, componentEdit } = get()
  const { objectIds, openGroupIds } = pickRestoredSelection({
    before: before.layers,
    after,
    openGroupIds: before.openGroupIds,
    changedIds,
    selectedIds: before.selectedIds,
    outsideIds: componentEdit?.baselineIds,
  })
  openGroupIds.forEach((id) => {
    const group = canvas.getObjects().find((o) => o.data?.id === id)
    if (group) get().enterGroup(group)
  })
  // 描く道具を持っている間は、道具を選んだときと同じく、何も選ばない
  if (!SELECTING_TOOLS.has(get().selectedTool)) return
  const picked = new Set(objectIds)
  selectObjects(
    canvas,
    canvas.getObjects().filter((o) => picked.has(o.data?.id ?? ''))
  )
  const active = canvas.getActiveObject()
  if (active) revealBox(canvas, getSceneBox(active))
}

// undo/redo 共通: 指定インデックスの履歴スナップショットを canvas/layers へ適用する。
const applyHistorySnapshot = async (
  get: () => CanvasStore,
  set: (partial: Partial<CanvasStore>) => void,
  newIndex: number
): Promise<void> => {
  const { fabricCanvas: canvas, history, historyIndex, layers, openGroupIds } = get()
  const snapshot = history[newIndex]
  if (!canvas || !snapshot) return
  const before = { layers, openGroupIds, selectedIds: readSelectedIds(canvas) }
  // 戻す（やり直す）変更は、2つの記録のうち新しい方に残っている
  const { selectedIds: changedIds } = history[Math.max(historyIndex, newIndex)]
  set({ isUndoRedoAction: true, historyIndex: newIndex })
  // 読み込みを待つ間に保存されることもある。グループが壊れた形で残らないよう、控えは内容と同時に捨てる
  const unlisten = listen(canvas, { 'canvas:cleared': () => dropGroupSessions(canvas) })
  try {
    canvas.discardActiveObject()
    const json = readBoard(snapshot.board)
    await new Promise<void>((resolve) => canvas.loadFromJSON(json, () => resolve()))
    // loadFromJSON が保存時点の背景を復元するため、現在のユーザー設定を再適用
    const { components, tokensData } = get()
    canvas.backgroundColor = getBoardColor(get())
    set({ layers: [...snapshot.layers], openGroupIds: [], selectedLayerIds: [] })
    // 読み込みを待つ間に、別のタブの変更が記録に入っていることがある（rebaseHistory）
    const library = get().history[get().historyIndex] ?? snapshot
    if (components !== library.components) get().restoreComponents(library.components)
    if (tokensData !== library.tokensData) get().restoreTokens(library.tokensData)
    get().restoreEditSession(snapshot.componentEdit)
    // 別のページで更新された部品に、履歴の中の古い版を合わせる
    await get().syncCanvasInstances()
    get().syncLayerOrder()
    selectRestored(get, canvas, before, changedIds)
    canvas.requestRenderAll()
  } finally {
    unlisten()
    set({ isUndoRedoAction: false })
  }
  // 明暗を切り替える前の記録は、いまの明暗に合わせて決め直した色に置き換える
  if (snapshot.boardColor !== getBoardColor(get())) get().amendHistory()
}

export const createHistorySlice: StateCreator<CanvasStore, [], [], HistorySlice> = (set, get) => {
  const cancelTimer = () => {
    if (timer) clearTimeout(timer)
    timer = null
  }

  // いまの状態を書き出す。書き出せなければ null
  const takeSnapshot = (previous?: HistorySnapshot): HistorySnapshot | null => {
    const { fabricCanvas, layers, components, tokensData, componentEdit } = get()
    if (!fabricCanvas) return null
    // 重なり方が変わって決め直した文字の色も、同じ1回の取り消しで戻るようにする
    get().settleColors()
    try {
      const board = recordBoard(fabricCanvas, previous?.board)
      const selectedIds = readSelectedIds(fabricCanvas)
      return {
        board,
        layers: [...layers],
        components,
        tokensData,
        componentEdit,
        selectedIds,
        boardColor: getBoardColor(get()),
      }
    } catch (e) {
      console.warn('Failed to snapshot canvas for history:', e)
      return null
    }
  }

  // 位置を省くと、最後の記録を、いまの状態とする
  const replaceHistory = (history: HistorySnapshot[], historyIndex = history.length - 1) => {
    set({ history, historyIndex })
    keepOnlyImages(history.flatMap((h) => h.board.imageKeys))
  }

  // 続けて押されても順に1つずつ戻す
  const step = (direction: 1 | -1) => {
    queue = queue
      .then(() => {
        get().flushHistory()
        const { history, historyIndex } = get()
        const next = historyIndex + direction
        return next < 0 || next >= history.length ? undefined : applyHistorySnapshot(get, set, next)
      })
      .catch((e) => console.error('Failed to apply history:', e))
  }

  return {
    history: [],
    historyIndex: -1,
    isUndoRedoAction: false,
    saveHistory: () => {
      cancelTimer()
      const { fabricCanvas, history, historyIndex, isUndoRedoAction } = get()
      if (!fabricCanvas || isUndoRedoAction) return
      const previous = history[historyIndex]
      const snapshot = takeSnapshot(previous)
      if (!snapshot) {
        // 記録できなかった変更が、次の取り消しで前の変更と一緒に消えないよう、ここより前へは戻せなくする
        replaceHistory([])
        return
      }
      // 1つの操作でも、要素の出し入れのイベントと操作の側の両方から呼ばれる。
      // 同じ内容を積むと、取り消しを押しても何も変わらない回ができてしまう
      if (previous && isSameSnapshot(previous, snapshot)) return

      // 現在位置より後の履歴を削除し、上限を超えたら古いものから捨てる
      const next = [...history.slice(0, historyIndex + 1), snapshot]
      while (next.length > MIN_HISTORY_LENGTH && isOverLimit(next)) next.shift()
      replaceHistory(next)
    },
    scheduleHistory: () => {
      if (get().isUndoRedoAction) return
      cancelTimer()
      timer = setTimeout(() => {
        timer = null
        const { fabricCanvas: canvas, isUndoRedoAction } = get()
        if (!canvas || isUndoRedoAction) return
        // ドラッグや文字の入力が続いている間は、終わるまで待つ
        const active = canvas.getActiveObject?.() as { isEditing?: boolean } | null | undefined
        if (internalsOf(canvas)._currentTransform || active?.isEditing) get().scheduleHistory()
        else get().saveHistory()
      }, HISTORY_DELAY_MS)
    },
    flushHistory: () => {
      if (timer) get().saveHistory()
    },
    commitEdits: () => {
      const { fabricCanvas: canvas } = get()
      if (canvas) stopTextEditing(canvas)
      get().flushHistory()
    },
    dropRecentHistory: (isTransient) => {
      cancelTimer()
      const { history, historyIndex } = get()
      let last = historyIndex
      while (last >= 0 && isTransient(history[last])) last -= 1
      replaceHistory(history.slice(0, last + 1))
    },
    amendHistory: () => {
      get().flushHistory()
      const { history, historyIndex, isUndoRedoAction } = get()
      const current = history[historyIndex]
      if (!current || isUndoRedoAction) {
        get().saveHistory()
        return
      }
      const snapshot = takeSnapshot(history[historyIndex - 1])
      if (!snapshot || isSameSnapshot(current, snapshot)) return
      // 取り消したときに選び直す要素は、その操作をしたときのままにする
      const amended = { ...snapshot, selectedIds: current.selectedIds }
      replaceHistory(
        history.map((h) => (h === current ? amended : h)),
        historyIndex
      )
    },
    rebaseHistory: () => {
      const { history, historyIndex, components, tokensData } = get()
      const current = history[historyIndex]
      if (!current) return
      // このタブで部品やトークンを変えた所を越えて戻すと、別のタブの変更も消えるため、その先は捨てる
      let from = historyIndex
      while (from > 0 && isSameLibrary(history[from - 1], current)) from -= 1
      let to = historyIndex + 1
      while (to < history.length && isSameLibrary(history[to], current)) to += 1
      replaceHistory(
        history.slice(from, to).map((h) => ({ ...h, components, tokensData })),
        historyIndex - from
      )
    },
    undo: () => step(-1),
    redo: () => step(1),
    clearHistory: () => {
      cancelTimer()
      replaceHistory([])
    },
    canUndo: () => !!timer || get().historyIndex > 0,
    canRedo: () => {
      const { history, historyIndex } = get()
      return historyIndex < history.length - 1
    },
  }
}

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
import { keepOnlyImages } from '../canvas/imageRefs'
import { internalsOf } from '../canvas/internals'
import { dropGroupSessions } from '../groups/groupEditing'
import { getSelectedRoots, selectObjects } from '../editor/objectGraph'
import { pickRestoredSelection } from '../editor/restoredSelection'
import { getSceneBox } from '../geometry/absolute'
import { stopTextEditing } from '../text/writing'
import { getDefaultBackground } from './themeSlice'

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
interface HistorySnapshot {
  board: BoardRecord
  layers: Layer[]
  components: ComponentDefinition[]
  tokensData: TokensData
  componentEdit: ComponentEditSession | null
  selectedIds: string[]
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
  clearHistory: () => void
  undo: () => void
  redo: () => void
  canUndo: () => boolean
  canRedo: () => boolean
}

let timer: ReturnType<typeof setTimeout> | null = null
let queue: Promise<void> = Promise.resolve()

const isSameLayers = (a: Layer[], b: Layer[]): boolean =>
  a.length === b.length && a.every((l, i) => l === b[i])

const isOverLimit = (history: HistorySnapshot[]): boolean =>
  history.length > MAX_HISTORY_LENGTH ||
  sizeOfRecords(history.map((h) => h.board)) > MAX_HISTORY_BYTES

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
  try {
    canvas.discardActiveObject()
    dropGroupSessions(canvas)
    const json = readBoard(snapshot.board)
    await new Promise<void>((resolve) => canvas.loadFromJSON(json, () => resolve()))
    // loadFromJSON が保存時点の背景を復元するため、現在のユーザー設定を再適用
    const { canvasBackground, theme, components, tokensData } = get()
    canvas.backgroundColor = canvasBackground || getDefaultBackground(theme)
    set({
      layers: [...snapshot.layers],
      openGroupIds: [],
      selectedObjectId: null,
      selectedLayerIds: [],
      selectedObjectProps: null,
    })
    if (components !== snapshot.components) get().restoreComponents(snapshot.components)
    if (tokensData !== snapshot.tokensData) get().restoreTokens(snapshot.tokensData)
    get().restoreEditSession(snapshot.componentEdit)
    // 別のページで更新された部品に、履歴の中の古い版を合わせる
    await get().syncCanvasInstances()
    selectRestored(get, canvas, before, changedIds)
    canvas.requestRenderAll()
  } finally {
    set({ isUndoRedoAction: false })
  }
}

export const createHistorySlice: StateCreator<CanvasStore, [], [], HistorySlice> = (set, get) => {
  const cancelTimer = () => {
    if (timer) clearTimeout(timer)
    timer = null
  }

  // 最後の記録を、いまの状態とする
  const replaceHistory = (history: HistorySnapshot[]) => {
    set({ history, historyIndex: history.length - 1 })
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
      const { fabricCanvas, layers, components, tokensData, componentEdit } = get()
      const { history, historyIndex, isUndoRedoAction } = get()
      if (!fabricCanvas || isUndoRedoAction) return

      const previous = history[historyIndex]
      let board: BoardRecord
      try {
        board = recordBoard(fabricCanvas, previous?.board)
      } catch (e) {
        // 記録できなかった変更が、次の取り消しで前の変更と一緒に消えないよう、ここより前へは戻せなくする
        console.warn('Failed to snapshot canvas for history:', e)
        replaceHistory([])
        return
      }

      // 同一内容の連続スナップショットは積まない。
      // add/remove 系操作は「object:added/removed のデバウンスリスナー」と
      // 「アクション内の明示 saveHistory()」の双方から呼ばれ二重記録され、
      // Undo を1回押しても見た目が変わらず2回押す必要が生じていた。
      // layers はストア全体でイミュータブル更新されるため、JSON.stringify せず
      // 長さ＋要素の参照比較（浅い比較）で等価判定できる（大量レイヤー時の負荷を回避）。
      if (
        previous &&
        previous.components === components &&
        previous.tokensData === tokensData &&
        isSameLayers(previous.layers, layers) &&
        isSameBoard(previous.board, board)
      ) {
        return
      }

      const snapshot: HistorySnapshot = {
        board,
        layers: [...layers],
        components,
        tokensData,
        componentEdit,
        selectedIds: readSelectedIds(fabricCanvas),
      }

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

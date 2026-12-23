import type { StateCreator } from 'zustand'
import type { Layer } from '@/types'
import type { CanvasStore } from '../store'
import type { ComponentDefinition, ComponentEditSession } from '../components/componentTypes'
import type { TokensData } from '../tokens/tokenTypes'
import { serializeCanvas, type SerializedCanvas } from '../canvas/serialize'
import { attachImages, detachImages } from '../canvas/imageRefs'
import { internalsOf } from '../canvas/internals'
import { dropGroupSessions } from '../groups/groupEditing'
import { getSelectedRoots, selectObjects } from '../editor/objectGraph'
import { stopTextEditing } from '../text/writing'
import { getDefaultBackground } from './themeSlice'

const MAX_HISTORY_LENGTH = 100
// 履歴全体のメモリ上限。これを超えたら古いスナップショットを破棄する（OOM 対策）
const MAX_HISTORY_BYTES = 30 * 1024 * 1024 // 30MB
// 単一スナップショットがこのサイズを超える場合は履歴記録をスキップする
const MAX_SNAPSHOT_BYTES = 10 * 1024 * 1024 // 10MB
// 続けて起きる変更（まとめて追加、スライダーの操作など）を1回分の取り消しにまとめる時間
const HISTORY_DELAY_MS = 300

// Undo/Redo用の履歴スナップショット
interface HistorySnapshot {
  canvasJSON: string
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

const readSelectedIds = (canvas: CanvasStore['fabricCanvas']): string[] =>
  canvas && typeof canvas.getActiveObject === 'function'
    ? getSelectedRoots(canvas).flatMap((o) => o.data?.id ?? [])
    : []

// undo/redo 共通: 指定インデックスの履歴スナップショットを canvas/layers へ適用する。
const applyHistorySnapshot = async (
  get: () => CanvasStore,
  set: (partial: Partial<CanvasStore>) => void,
  newIndex: number
): Promise<void> => {
  const { fabricCanvas: canvas, history, openGroupIds } = get()
  const snapshot = history[newIndex]
  if (!canvas || !snapshot) return
  const selected = readSelectedIds(canvas)
  set({ isUndoRedoAction: true, historyIndex: newIndex })
  try {
    canvas.discardActiveObject()
    dropGroupSessions(canvas)
    const json = attachImages(JSON.parse(snapshot.canvasJSON) as SerializedCanvas)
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

    openGroupIds.forEach((id) => {
      const group = canvas.getObjects().find((o) => o.data?.id === id)
      if (group) get().enterGroup(group)
    })
    const pick = (ids: string[]) =>
      canvas.getObjects().filter((o) => !!o.data?.id && ids.includes(o.data.id))
    const kept = pick(selected)
    selectObjects(canvas, kept.length > 0 ? kept : pick(snapshot.selectedIds))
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
      const state = get()
      const { fabricCanvas, layers, components, tokensData, componentEdit } = state
      const { history, historyIndex, isUndoRedoAction } = state
      if (!fabricCanvas || isUndoRedoAction) return

      // 巨大画像を含む canvas では toJSON / stringify が失敗・OOM することがあるため
      // 履歴記録は best-effort に留め、失敗してもアプリは継続させる
      let canvasJSON: string
      try {
        canvasJSON = JSON.stringify(detachImages(serializeCanvas(fabricCanvas)))
      } catch (e) {
        console.warn('Failed to snapshot canvas for history:', e)
        return
      }

      // スナップショット単体が大きすぎる場合は履歴に積まない。
      // Undo を諦める代わりにアプリの安定性を優先する
      if (canvasJSON.length > MAX_SNAPSHOT_BYTES) {
        console.warn(
          `Skipping history snapshot: canvas size ${(canvasJSON.length / 1024 / 1024).toFixed(1)}MB exceeds limit`
        )
        return
      }

      // 同一内容の連続スナップショットは積まない。
      // add/remove 系操作は「object:added/removed のデバウンスリスナー」と
      // 「アクション内の明示 saveHistory()」の双方から呼ばれ二重記録され、
      // Undo を1回押しても見た目が変わらず2回押す必要が生じていた。
      // layers はストア全体でイミュータブル更新されるため、JSON.stringify せず
      // 長さ＋要素の参照比較（浅い比較）で等価判定できる（大量レイヤー時の負荷を回避）。
      const prev = history[historyIndex]
      if (
        prev &&
        prev.canvasJSON === canvasJSON &&
        prev.components === components &&
        prev.tokensData === tokensData &&
        isSameLayers(prev.layers, layers)
      ) {
        return
      }

      const snapshot: HistorySnapshot = {
        canvasJSON,
        layers: [...layers],
        components,
        tokensData,
        componentEdit,
        selectedIds: readSelectedIds(fabricCanvas),
      }

      // 現在位置より後の履歴を削除
      const newHistory = history.slice(0, historyIndex + 1)
      newHistory.push(snapshot)

      // 件数キャップ
      while (newHistory.length > MAX_HISTORY_LENGTH) {
        newHistory.shift()
      }

      // バイト数キャップ（合計が閾値超なら古いものから捨てる）
      let totalBytes = newHistory.reduce((sum, s) => sum + s.canvasJSON.length, 0)
      while (newHistory.length > 1 && totalBytes > MAX_HISTORY_BYTES) {
        const dropped = newHistory.shift()
        if (dropped) totalBytes -= dropped.canvasJSON.length
      }

      set({
        history: newHistory,
        historyIndex: newHistory.length - 1,
      })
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
      set({ history: history.slice(0, last + 1), historyIndex: last })
    },
    undo: () => step(-1),
    redo: () => step(1),
    clearHistory: () => {
      cancelTimer()
      set({ history: [], historyIndex: -1 })
    },
    canUndo: () => !!timer || get().historyIndex > 0,
    canRedo: () => {
      const { history, historyIndex } = get()
      return historyIndex < history.length - 1
    },
  }
}

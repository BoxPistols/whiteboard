import type { StateCreator } from 'zustand'
import type { CanvasStore } from '../store'
import type { TokensData, DesignToken, TokenType, TokenValue, ModeId } from '../tokens/tokenTypes'
import {
  TOKENS_STORAGE_KEY,
  createEmptyTokensData,
  TOKEN_TYPE_DEFAULT_VALUE,
  STARTER_TOKENS,
  TOKEN_USAGES,
  MODE_DARK,
  type BindableProp,
  type TokenUsage,
} from '../tokens/tokenConstants'
import { readSelectionProps } from '../editor/objectProps'
import { refitGroupInPlace } from '../geometry/resize'
import { getActiveTarget } from '../text/editingOwner'
import { normalizeTokensData, readTokensData } from '../tokens/normalizeTokens'
import {
  cleanCollectionName,
  cleanTokenName,
  getCollectionLabel,
  uniqueName,
} from '../tokens/tokenNames'

// デザイントークンのレジストリ（ボード全体・localStorage 永続化）のスライス。
// 解決レイヤー（tokenResolver）は別モジュール。ここは純粋なレジストリ CRUD のみ。
export interface TokensSlice {
  tokensData: TokensData
  // 変更のたびに +1。Canvas 側の再解決エフェクトのトリガーに使う（履歴/保存は汚さない）
  tokensVersion: number
  // トークン管理モーダルの表示状態（showShortcutsModal と同様の UI フラグ）
  showTokenManager: boolean
  setShowTokenManager: (show: boolean) => void
  // 名前が重なったら番号を付ける。作ったコレクションの ID を返す
  addCollection: (name: string) => string
  removeCollection: (id: string) => void
  // 空の名前では変えない
  renameCollection: (id: string, name: string) => void
  addMode: (name: string) => void
  removeMode: (id: ModeId) => void
  addToken: (input: {
    name: string
    collectionId: string
    type: TokenType
    values?: Record<ModeId, TokenValue>
  }) => string
  // 用途に合った名前と値でトークンを作り、ID を返す
  createToken: (
    usage: TokenUsage,
    options?: { value?: TokenValue; collectionId?: string }
  ) => string
  // 基本セットを追加する（同名のトークンは上書きしない）
  addStarterTokens: () => void
  // 選択中の要素が持つ値からトークンを作り、そのまま紐付ける。値が無ければ何もしない
  createTokenFromSelection: (prop: BindableProp) => string | undefined
  // ファイルから読み込んだトークンを統合する（同じIDは読み込んだ値を使う）
  mergeTokens: (raw: unknown) => void
  // 名前が空なら名前だけは変えず、重なったら番号を付ける
  updateToken: (id: string, updates: Partial<Omit<DesignToken, 'id'>>) => void
  removeToken: (id: string) => void
  setTokensData: (data: TokensData) => void
  // Undo/Redo で以前の内容に戻す
  restoreTokens: (data: TokensData) => void
  loadSavedTokens: () => void
}

// localStorage へ保存（SSR ガード + try/catch、他スライスと同パターン）
const persistTokens = (data: TokensData) => {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(TOKENS_STORAGE_KEY, JSON.stringify(data))
  } catch (e) {
    console.error('Failed to save tokens:', e)
  }
}

// すべてのモードに同じ値を入れる
const valuesForAll = (data: TokensData, value: TokenValue): Record<ModeId, TokenValue> =>
  Object.fromEntries(data.modes.map((m) => [m.id, value]))

const tokenNamesIn = (data: TokensData, collectionId: string, exceptId?: string): Set<string> =>
  new Set(
    data.tokens
      .filter((t) => t.collectionId === collectionId && t.id !== exceptId)
      .map((t) => t.name)
  )

// はじめからあるコレクションは、保存している名前と画面の名前が違うため、両方を入れる
const collectionNames = (data: TokensData, exceptId?: string): Set<string> =>
  new Set(
    data.collections
      .filter((c) => c.id !== exceptId)
      .flatMap((c) => [c.name, getCollectionLabel(c)])
  )

// トークンの追加先が1つも無ければ、はじめのコレクションを作る
const withCollection = (data: TokensData): TokensData =>
  data.collections.length > 0
    ? data
    : normalizeTokensData({ ...data, collections: createEmptyTokensData().collections })

// 図形の寸法には細かい端数が付くことがあるため、画面に出る桁にそろえる
const roundValue = (value: TokenValue): TokenValue =>
  typeof value === 'number' ? Math.round(value * 100) / 100 : value

export const createTokensSlice: StateCreator<CanvasStore, [], [], TokensSlice> = (set, get) => {
  // 共通: 新しい TokensData を確定し、永続化 + version bump
  const apply = (next: TokensData) => {
    persistTokens(next)
    set({ tokensData: next, tokensVersion: get().tokensVersion + 1 })
    // ここまでで、使っている要素の見た目が変わる。文字の大きさなどが変わると、
    // 自動で並べるフレームの中の間隔と、まとめて選んだときの枠もずれるため、合わせ直す。
    // グループや部品を開いている間は、出してある中身の形が崩れるため、並びには触れない
    const { openGroupIds, componentEdit, settleFrames } = get()
    if (openGroupIds.length === 0 && !componentEdit) settleFrames()
    const active = getActiveTarget(get().fabricCanvas)
    if (!active) return
    if (active.type === 'activeSelection') refitGroupInPlace(active)
    // 選んでいる要素の値を、パネルが読み直せるようにする
    set({ selectedObjectProps: readSelectionProps(active) })
  }
  // 利用者による変更。取り消せるよう履歴にも残す
  const commit = (next: TokensData) => {
    apply(next)
    get().scheduleHistory()
  }

  return {
    tokensData: createEmptyTokensData(),
    tokensVersion: 0,
    showTokenManager: false,
    setShowTokenManager: (show) => set({ showTokenManager: show }),
    addCollection: (name) => {
      const { tokensData } = get()
      const collection = {
        id: crypto.randomUUID(),
        name: uniqueName(cleanCollectionName(name), collectionNames(tokensData)),
        modeIds: tokensData.modes.map((m) => m.id),
      }
      commit({ ...tokensData, collections: [...tokensData.collections, collection] })
      return collection.id
    },
    removeCollection: (id) => {
      const { tokensData } = get()
      commit({
        ...tokensData,
        collections: tokensData.collections.filter((c) => c.id !== id),
        // コレクション削除時は配下トークンも削除（孤児トークン防止）
        tokens: tokensData.tokens.filter((t) => t.collectionId !== id),
      })
    },
    renameCollection: (id, name) => {
      const { tokensData } = get()
      const cleaned = cleanCollectionName(name)
      if (!cleaned) return
      const next = uniqueName(cleaned, collectionNames(tokensData, id))
      commit({
        ...tokensData,
        collections: tokensData.collections.map((c) => (c.id === id ? { ...c, name: next } : c)),
      })
    },
    addMode: (name) => {
      const { tokensData } = get()
      const modeId = crypto.randomUUID()
      const firstMode = tokensData.modes[0]?.id
      commit({
        ...tokensData,
        modes: [...tokensData.modes, { id: modeId, name }],
        // 全コレクションに新モードを追加
        collections: tokensData.collections.map((c) => ({
          ...c,
          modeIds: [...c.modeIds, modeId],
        })),
        // 各トークンに新モードの値をシード（先頭モードの値をコピー＝orphan undefined を避ける）
        tokens: tokensData.tokens.map((t) => ({
          ...t,
          values: {
            ...t.values,
            [modeId]:
              firstMode !== undefined ? t.values[firstMode] : TOKEN_TYPE_DEFAULT_VALUE[t.type],
          },
        })),
      })
    },
    removeMode: (id) => {
      const { tokensData } = get()
      // 最後の1モードは残す（全消し防止）
      if (tokensData.modes.length <= 1) return
      commit({
        ...tokensData,
        modes: tokensData.modes.filter((m) => m.id !== id),
        collections: tokensData.collections.map((c) => ({
          ...c,
          modeIds: c.modeIds.filter((mid) => mid !== id),
        })),
        tokens: tokensData.tokens.map((t) => {
          const { [id]: _removed, ...rest } = t.values
          return { ...t, values: rest }
        }),
      })
    },
    addToken: ({ name, collectionId, type, values }) => {
      const { tokensData } = get()
      const token: DesignToken = {
        id: crypto.randomUUID(),
        name: uniqueName(cleanTokenName(name), tokenNamesIn(tokensData, collectionId)),
        collectionId,
        type,
        values: values ?? valuesForAll(tokensData, TOKEN_TYPE_DEFAULT_VALUE[type]),
      }
      commit({ ...tokensData, tokens: [...tokensData.tokens, token] })
      return token.id
    },
    createToken: (usage, { value, collectionId } = {}) => {
      const data = withCollection(get().tokensData)
      if (data !== get().tokensData) commit(data)
      const { type, initialValue } = TOKEN_USAGES.find((u) => u.id === usage) ?? TOKEN_USAGES[0]
      const names = new Set(data.tokens.map((t) => t.name))
      let n = 1
      while (names.has(`${usage}/custom-${n}`)) n += 1
      return get().addToken({
        name: `${usage}/custom-${n}`,
        collectionId: collectionId ?? data.collections[0].id,
        type,
        values: valuesForAll(data, roundValue(value ?? initialValue)),
      })
    },
    addStarterTokens: () => {
      const { tokensData } = get()
      const names = new Set(tokensData.tokens.map((t) => t.name))
      const { collections } = withCollection(tokensData)
      const added = STARTER_TOKENS.filter((t) => !names.has(t.name)).map(
        ({ name, type, light, dark }): DesignToken => ({
          id: crypto.randomUUID(),
          name,
          collectionId: collections[0].id,
          type,
          values: Object.fromEntries(
            tokensData.modes.map((m) => [m.id, m.id === MODE_DARK ? (dark ?? light) : light])
          ),
        })
      )
      commit({ ...tokensData, collections, tokens: [...tokensData.tokens, ...added] })
    },
    createTokenFromSelection: (prop) => {
      // 画面に出している値は、明暗を切り替えた後などに古いことがあるため、ボードから読む
      const active = getActiveTarget(get().fabricCanvas)
      const value = active ? readSelectionProps(active)[prop] : undefined
      const usage = TOKEN_USAGES.find((u) => u.props.includes(prop))
      if (value === undefined || !usage) return undefined
      const id = get().createToken(usage.id, { value })
      get().bindObjectProperty(prop, id)
      return id
    },
    mergeTokens: (raw) => {
      const data = readTokensData(raw)
      if (!data) return
      const { tokensData } = get()
      const merge = <T extends { id: string }>(current: T[], incoming: T[]): T[] => [
        ...new Map([...current, ...incoming].map((item) => [item.id, item])).values(),
      ]
      commit(
        normalizeTokensData({
          ...tokensData,
          modes: merge(tokensData.modes, data.modes),
          collections: merge(tokensData.collections, data.collections),
          tokens: merge(tokensData.tokens, data.tokens),
        })
      )
    },
    updateToken: (id, updates) => {
      const { tokensData } = get()
      const token = tokensData.tokens.find((t) => t.id === id)
      if (!token) return
      const next = { ...token, ...updates }
      const name = cleanTokenName(next.name) || token.name
      next.name = uniqueName(name, tokenNamesIn(tokensData, next.collectionId, id))
      commit({ ...tokensData, tokens: tokensData.tokens.map((t) => (t.id === id ? next : t)) })
    },
    removeToken: (id) => {
      const { tokensData } = get()
      commit({ ...tokensData, tokens: tokensData.tokens.filter((t) => t.id !== id) })
    },
    setTokensData: (data) => {
      // DTCG インポート等の一括置換
      commit(data)
    },
    restoreTokens: apply,
    loadSavedTokens: () => {
      if (typeof window === 'undefined') return
      try {
        const saved = localStorage.getItem(TOKENS_STORAGE_KEY)
        if (!saved) return
        const data = readTokensData(JSON.parse(saved))
        // version bump はしない（ロードは「変更」ではない）
        if (data) set({ tokensData: normalizeTokensData(data) })
      } catch (e) {
        console.error('Failed to load tokens:', e)
      }
    },
  }
}

import type { StateCreator } from 'zustand'
import { readJson, toWriteError, writeJson } from '../dom/safeStorage'
import type { CanvasStore } from '../store'
import type {
  DesignToken,
  ModeId,
  Removable,
  TokensData,
  TokenType,
  TokenValue,
} from '../tokens/tokenTypes'
import {
  TOKENS_STORAGE_KEY,
  createEmptyTokensData,
  TOKEN_TYPE_DEFAULT_VALUE,
  STARTER_TOKENS,
  TOKEN_USAGES,
  MODE_DARK,
  MODE_LIGHT,
  type BindableProp,
  type TokenUsage,
} from '../tokens/tokenConstants'
import { getBoardColor, getBoardTone } from '../editor/boardTone'
import {
  canBindToken,
  listTokenTargets,
  readObjectProps,
  readSelectionProps,
  selectedObjectsOf,
} from '../editor/objectProps'
import { readOtherToneColor } from '../editor/themeColors'
import { getActiveTarget } from '../text/editingOwner'
import { mergeTokensData, type TokenMerge } from '../tokens/mergeTokens'
import { normalizeTokensData, readTokensData } from '../tokens/normalizeTokens'
import {
  cleanCollectionName,
  cleanTokenName,
  getCollectionLabel,
  uniqueName,
} from '../tokens/tokenNames'
import { withoutRemoved } from '../tokens/visibleTokens'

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
  // 消したものは一覧に出さない。使っていた要素の見た目は変わらない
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
    // value は、いまのボードの明るさでの値。otherValue は、もう片方の明るさでの値（省くと同じ値）
    options?: { value?: TokenValue; otherValue?: TokenValue; collectionId?: string }
  ) => string
  // 基本セットを追加する（同名のトークンは上書きしない）
  addStarterTokens: () => void
  // 選択中の要素が持つ値からトークンを作り、そのまま紐付ける。値が無ければ何もしない
  createTokenFromSelection: (prop: BindableProp) => string | undefined
  // ほかのボードのトークンを加える。同じトークンは、いまの値を残す。
  // 返り値の aliases で、読み込む要素が使うトークンを、いまあるものに読み替える
  mergeTokens: (raw: unknown) => Pick<TokenMerge, 'aliases' | 'hasKeptValues'>
  // 名前が空なら名前だけは変えず、重なったら番号を付ける
  updateToken: (id: string, updates: Partial<Omit<DesignToken, 'id'>>) => void
  removeToken: (id: string) => void
  setTokensData: (data: TokensData) => void
  // Undo/Redo で以前の内容に戻す
  restoreTokens: (data: TokensData) => void
  loadSavedTokens: () => void
}

// すべてのモードに同じ値を入れる
const valuesForAll = (data: TokensData, value: TokenValue): Record<ModeId, TokenValue> =>
  Object.fromEntries(data.modes.map((m) => [m.id, value]))

const tokenNamesIn = (data: TokensData, collectionId: string, exceptId?: string): Set<string> =>
  new Set(
    withoutRemoved(data)
      .tokens.filter((t) => t.collectionId === collectionId && t.id !== exceptId)
      .map((t) => t.name)
  )

// はじめからあるコレクションは、保存している名前と画面の名前が違うため、両方を入れる
const collectionNames = (data: TokensData, exceptId?: string): Set<string> =>
  new Set(
    withoutRemoved(data)
      .collections.filter((c) => c.id !== exceptId)
      .flatMap((c) => [c.name, getCollectionLabel(c)])
  )

// トークンの追加先が1つも無ければ、はじめのコレクションを作る。消してあったら、一覧に戻す
const withCollection = (data: TokensData): TokensData => {
  if (withoutRemoved(data).collections.length > 0) return data
  const { collections } = createEmptyTokensData()
  const removed = data.collections.filter(({ id }) => !collections.some((c) => c.id === id))
  return normalizeTokensData({ ...data, collections: [...collections, ...removed] })
}

const markRemoved = <T extends Removable>(items: T[], isTarget: (item: T) => boolean): T[] =>
  items.map((item) => (isTarget(item) ? { ...item, isRemoved: true } : item))

// 図形の寸法には細かい端数が付くことがあるため、画面に出る桁にそろえる
const roundValue = (value: TokenValue): TokenValue =>
  typeof value === 'number' ? Math.round(value * 100) / 100 : value

export const createTokensSlice: StateCreator<CanvasStore, [], [], TokensSlice> = (set, get) => {
  // 共通: 新しい TokensData を確定し、永続化 + version bump
  const apply = (next: TokensData) => {
    const error = writeJson(TOKENS_STORAGE_KEY, next)
    get().setSaveError('tokens', error && toWriteError(error))
    set({ tokensData: next, tokensVersion: get().tokensVersion + 1 })
    // ここまでで、使っている要素の見た目が変わる（useCanvasTheme）。
    // 選んでいる要素の値を、パネルが読み直せるようにする
    const active = getActiveTarget(get().fabricCanvas)
    if (active) set({ selectedObjectProps: readSelectionProps(active) })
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
        collections: markRemoved(tokensData.collections, (c) => c.id === id),
        tokens: markRemoved(tokensData.tokens, (t) => t.collectionId === id),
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
      if (withoutRemoved(tokensData).modes.length <= 1) return
      commit({ ...tokensData, modes: markRemoved(tokensData.modes, (m) => m.id === id) })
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
    createToken: (usage, { value, otherValue, collectionId } = {}) => {
      const data = withCollection(get().tokensData)
      if (data !== get().tokensData) commit(data)
      const { type, initialValue } = TOKEN_USAGES.find((u) => u.id === usage) ?? TOKEN_USAGES[0]
      const { tokens, collections } = withoutRemoved(data)
      const otherTone = getBoardTone(get()) === MODE_DARK ? MODE_LIGHT : MODE_DARK
      const names = new Set(tokens.map((t) => t.name))
      let n = 1
      while (names.has(`${usage}/custom-${n}`)) n += 1
      return get().addToken({
        name: `${usage}/custom-${n}`,
        collectionId: collectionId ?? collections[0].id,
        type,
        values: {
          ...valuesForAll(data, roundValue(value ?? initialValue)),
          ...(otherValue !== undefined && { [otherTone]: otherValue }),
        },
      })
    },
    addStarterTokens: () => {
      const { tokensData } = get()
      const names = new Set(withoutRemoved(tokensData).tokens.map((t) => t.name))
      const data = withCollection(tokensData)
      const { id: collectionId } = withoutRemoved(data).collections[0]
      const added = STARTER_TOKENS.filter((t) => !names.has(t.name)).map(
        ({ name, type, light, dark }): DesignToken => ({
          id: crypto.randomUUID(),
          name,
          collectionId,
          type,
          values: Object.fromEntries(
            tokensData.modes.map((m) => [m.id, m.id === MODE_DARK ? (dark ?? light) : light])
          ),
        })
      )
      commit({ ...data, tokens: [...data.tokens, ...added] })
    },
    createTokenFromSelection: (prop) => {
      // 画面に出している値は、明暗を切り替えた後などに古いことがあるため、ボードから読む
      const canvas = get().fabricCanvas
      const active = getActiveTarget(canvas)
      const source =
        active &&
        selectedObjectsOf(active)
          .flatMap(listTokenTargets)
          .find((obj) => canBindToken(obj, prop))
      const usage = TOKEN_USAGES.find((u) => u.props.includes(prop))
      if (!canvas || !source || !usage) return undefined
      const value = readObjectProps(source)[prop]
      if (value === undefined) return undefined
      // もう片方の明るさには、トークンを使わないときに見えるのと同じ色を入れる
      const isColor = prop === 'fill' || prop === 'stroke' || prop === 'textFill'
      const otherValue = isColor
        ? readOtherToneColor(canvas, source, prop, getBoardColor(get()))
        : undefined
      const id = get().createToken(usage.id, { value, otherValue })
      get().bindObjectProperty(prop, id)
      return id
    },
    mergeTokens: (raw) => {
      const incoming = readTokensData(raw)
      if (!incoming) return { aliases: new Map(), hasKeptValues: false }
      const { data, ...result } = mergeTokensData(get().tokensData, incoming)
      if (data.tokens.length > get().tokensData.tokens.length) commit(data)
      return result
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
      commit({ ...tokensData, tokens: markRemoved(tokensData.tokens, (t) => t.id === id) })
    },
    setTokensData: (data) => {
      // DTCG インポート等の一括置換
      commit(data)
    },
    restoreTokens: apply,
    loadSavedTokens: () => {
      const data = readTokensData(readJson(TOKENS_STORAGE_KEY))
      // version bump はしない（ロードは「変更」ではない）
      if (data) set({ tokensData: normalizeTokensData(data) })
    },
  }
}

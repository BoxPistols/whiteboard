import { create } from 'zustand'
import { FIRST_TOOLS, rememberTool, type ToolGroupId } from './editor/toolGroups'
import type { Tool } from '@/types'
import type { fabric } from 'fabric'
import type { LineHeads } from './canvasUtils'
import type { LineShape } from './geometry/linear'
import type { FrameLayout } from './frames/frameTypes'
import type { LabelAlign } from './label/labelTypes'
import { savePagesToDB } from './storage'
import { listKeys, readItem, writeItem } from './dom/safeStorage'
import { CURRENT_MARK, LEGACY_MARK, MIGRATED_KEY } from './dom/storageKeys'
import { dropGroupSessions } from './groups/groupEditing'
import { createGridSlice, type GridSlice } from './slices/gridSlice'
import { createShortcutsSlice, type ShortcutsSlice } from './slices/shortcutsSlice'
import { createPanelSlice, type PanelSlice } from './slices/panelSlice'
import {
  createThemeSlice,
  type ThemeSlice,
  DARK_CANVAS_BG,
  LIGHT_CANVAS_BG,
} from './slices/themeSlice'
import {
  createStyleDefaultsSlice,
  type StyleDefaultsSlice,
  type StyleDefaults,
} from './slices/styleDefaultsSlice'
import { createImageStyleSlice, type ImageStyleSlice } from './slices/imageStyleSlice'
import { createNudgeSlice, type NudgeSlice } from './slices/nudgeSlice'
import { createNoticeSlice, type NoticeSlice } from './slices/noticeSlice'
import { createCloudSlice, type CloudSlice } from './slices/cloudSlice'
import { type Page, CANVAS_SERIALIZE_PROPS } from './storeHelpers'
import { createViewportSlice, type ViewportSlice, MIN_ZOOM, MAX_ZOOM } from './slices/viewportSlice'
import { createLayersSlice, type LayersSlice } from './slices/layersSlice'
import { createHistorySlice, type HistorySlice } from './slices/historySlice'
import { DEFAULT_PAGE_ID, createDefaultPages } from './editor/pageList'
import { createPagesSlice, type PagesSlice } from './slices/pagesSlice'
import { createObjectOpsSlice, type ObjectOpsSlice } from './slices/objectOpsSlice'
import { createEditSlice, type EditSlice } from './slices/editSlice'
import { createComponentsSlice, type ComponentsSlice } from './slices/componentsSlice'
import type { BindableProp } from './tokens/tokenConstants'
import { createTokensSlice, type TokensSlice } from './slices/tokensSlice'
import { createGroupEditSlice, type GroupEditSlice } from './slices/groupEditSlice'
import { createFramesSlice, type FramesSlice } from './slices/framesSlice'
import { createComponentEditSlice, type ComponentEditSlice } from './slices/componentEditSlice'

// ほかのファイルが store からまとめて読み込んでいるもの
export { CANVAS_SERIALIZE_PROPS, MIN_ZOOM, MAX_ZOOM, DARK_CANVAS_BG, LIGHT_CANVAS_BG }
export type { Page, StyleDefaults }

// 選択中の要素の種類。画面に出す設定項目を決めるために使う
export type SelectionKind =
  | 'shape'
  | 'sticky'
  | 'mosaic'
  | 'linear'
  | 'text'
  | 'pen'
  | 'image'
  | 'group'
  | 'instance'
  | 'frame'
  | 'mixed'

export interface ObjectProperties {
  kind?: SelectionKind
  // 複数選択のときの個数と、要素ごとに値が違う項目
  count?: number
  mixed?: (keyof ObjectProperties)[]
  // 色が要素ごとに違っても、透け具合（0〜1）がそろっているものの、その値
  sharedAlphas?: Partial<Record<'fill' | 'stroke' | 'textFill', number>>
  fill?: string
  stroke?: string
  strokeWidth?: number
  isDashed?: boolean
  // モザイクの1ますの大きさ
  mosaicSize?: number
  // 文字だけの要素と、図形の中の文字で共通
  text?: string
  // 文字を持つか。複数選択のときは、1つでも持っていれば true
  hasText?: boolean
  fontSize?: number
  textFill?: string
  textAlign?: LabelAlign
  bold?: boolean
  // 線・矢印の矢じり
  heads?: LineHeads
  // 線・矢印の形（まっすぐ・かぎ形）
  lineShape?: LineShape
  // フレームの自動配置（null は未設定）
  layout?: FrameLayout | null
  left?: number
  top?: number
  width?: number
  height?: number
  scaleX?: number
  scaleY?: number
  opacity?: number
  isArrow?: boolean
  // 各プロパティが参照するデザイントークンID（未参照なら undefined）。PropertiesPanel の表示に使う
  tokenRefs?: Partial<Record<BindableProp, string>>
  // トークンを当てられる項目。グループは、中の要素が持つもの
  bindable?: BindableProp[]
  angle?: number
  cornerRadius?: number
  // グループ内で使われている色（まとめて差し替えるため）
  groupColors?: string[]
  // 縦横比を固定してリサイズするか
  lockAspect?: boolean
  // 線・矢印（width を「長さ」として扱う）
  isLinear?: boolean
  // コンポーネントのインスタンスなら参照元のIDと、表示しているバリアント
  componentId?: string
  variantId?: string
}

export interface CanvasStore
  extends GridSlice,
    ShortcutsSlice,
    PanelSlice,
    ThemeSlice,
    StyleDefaultsSlice,
    NudgeSlice,
    ImageStyleSlice,
    NoticeSlice,
    ViewportSlice,
    LayersSlice,
    HistorySlice,
    PagesSlice,
    ObjectOpsSlice,
    TokensSlice,
    EditSlice,
    GroupEditSlice,
    FramesSlice,
    ComponentsSlice,
    ComponentEditSlice,
    CloudSlice {
  selectedTool: Tool
  // まとめたボタン（図形・線）ごとの、最後に使ったツール
  lastTools: Record<ToolGroupId, Tool>
  // true の間は、1つ描いても選択ツールへ戻らず続けて描ける
  isToolLocked: boolean
  selectedObjectId: string | null
  // カーソルの下にある要素。ボードでもレイヤー一覧でも、同じものを目立たせる
  hoveredObjectId: string | null
  fabricCanvas: fabric.Canvas | null
  selectedObjectProps: ObjectProperties | null
  // true の間はリサイズで線幅・文字・矢じりも比例させる（Figma の K ツール）
  scaleMode: boolean
  setSelectedTool: (tool: Tool, options?: { isLocked?: boolean }) => void
  setSelectedObjectId: (id: string | null) => void
  setHoveredObjectId: (id: string | null) => void
  setFabricCanvas: (canvas: fabric.Canvas | null) => void
  setSelectedObjectProps: (props: ObjectProperties | null) => void
  setScaleMode: (on: boolean) => void
  resetAll: () => void
}

const OLD_PREFIX = 'figma-clone-'
const NEW_PREFIX = 'twb-'

// 旧プレフィックスから新プレフィックスへのlocalStorageキー移行（モジュールレベルで一度だけ実行）
const migrateLocalStorageKeys = () => {
  if (typeof window === 'undefined' || readItem(MIGRATED_KEY)) return
  const oldKeys = listKeys().filter((key) => key.startsWith(OLD_PREFIX))
  const errors = oldKeys.map((key) => {
    const newKey = NEW_PREFIX + key.slice(OLD_PREFIX.length)
    return readItem(newKey) ? null : writeItem(newKey, readItem(key) ?? '')
  })
  // 写しきれなかったら、次に開いたときにもう一度試す
  if (errors.some(Boolean)) return
  writeItem(MIGRATED_KEY, oldKeys.length > 0 ? LEGACY_MARK : CURRENT_MARK)
}
migrateLocalStorageKeys()

// 状態は機能ごとのスライスに分けてあり、ここではそれらを1つのストアにまとめる
export const useCanvasStore = create<CanvasStore>((set, get, store) => ({
  // 画面の設定
  ...createThemeSlice(set, get, store),
  ...createPanelSlice(set, get, store),
  ...createGridSlice(set, get, store),
  ...createShortcutsSlice(set, get, store),
  ...createNudgeSlice(set, get, store),
  ...createImageStyleSlice(set, get, store),
  ...createNoticeSlice(set, get, store),
  ...createViewportSlice(set, get, store),
  // ボードの中身
  ...createPagesSlice(set, get, store),
  ...createLayersSlice(set, get, store),
  ...createHistorySlice(set, get, store),
  // 要素の編集
  ...createStyleDefaultsSlice(set, get, store),
  ...createObjectOpsSlice(set, get, store),
  ...createEditSlice(set, get, store),
  ...createGroupEditSlice(set, get, store),
  ...createFramesSlice(set, get, store),
  // 再利用（デザイントークンと部品）
  ...createTokensSlice(set, get, store),
  ...createComponentsSlice(set, get, store),
  ...createComponentEditSlice(set, get, store),
  // 自分のクラウドとの同期
  ...createCloudSlice(set, get, store),
  selectedTool: 'select',
  lastTools: FIRST_TOOLS,
  isToolLocked: false,
  selectedObjectId: null,
  hoveredObjectId: null,
  fabricCanvas: null,
  selectedObjectProps: null,
  scaleMode: false,
  setSelectedTool: (tool, { isLocked = false } = {}) =>
    set((s) => ({
      selectedTool: tool,
      lastTools: rememberTool(s.lastTools, tool),
      isToolLocked: isLocked,
      scaleMode: false,
    })),
  setScaleMode: (on) => set({ scaleMode: on, ...(on && { selectedTool: 'select' }) }),
  setSelectedObjectId: (id) => set({ selectedObjectId: id }),
  setHoveredObjectId: (id) => set({ hoveredObjectId: id }),
  setFabricCanvas: (canvas) => set({ fabricCanvas: canvas }),
  setSelectedObjectProps: (props) => set({ selectedObjectProps: props }),
  resetAll: () => {
    const { fabricCanvas: canvas } = get()
    // つないだままだと、消したことがクラウドにも伝わって、ほかの端末からも消える
    get().leaveCloud()
    get().restoreEditSession(null)
    if (canvas) {
      // clear() は背景色も消すため、控えておいて戻す
      const { backgroundColor } = canvas
      dropGroupSessions(canvas)
      canvas.clear()
      canvas.backgroundColor = backgroundColor
      canvas.setViewportTransform([1, 0, 0, 1, 0, 0])
    }

    const initialPages = createDefaultPages()
    if (typeof window !== 'undefined') {
      savePagesToDB(initialPages).catch((error) => {
        console.error('Failed to save reset state:', error)
      })
    }
    set({
      selectedTool: 'select',
      isToolLocked: false,
      scaleMode: false,
      selectedObjectId: null,
      selectedLayerIds: [],
      layers: [],
      zoom: 100,
      selectedObjectProps: null,
      openGroupIds: [],
      clipboard: null,
      pages: initialPages,
      currentPageId: DEFAULT_PAGE_ID,
    })
    // 消去した内容に戻れないよう、履歴も空にして始め直す
    get().clearHistory()
    get().saveHistory()
  },
}))

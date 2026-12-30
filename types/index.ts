// ツール選択用の型定義
export type Tool =
  | 'select'
  | 'hand'
  | 'frame'
  | 'rectangle'
  | 'circle'
  | 'diamond'
  | 'triangle'
  | 'mosaic'
  | 'line'
  | 'arrow'
  | 'text'
  | 'pencil'
  | 'eraser'
  | 'sticky'

// Figma互換のノード型定義
export type NodeType =
  | 'RECTANGLE'
  | 'ELLIPSE'
  | 'LINE'
  | 'TEXT'
  | 'VECTOR'
  | 'GROUP'
  | 'FRAME'
  | 'ARROW'
  | 'STICKY'
  | 'INSTANCE'
  | 'POLYGON'
  | 'SECTION' // 中の要素と一緒に動くフレーム。'FRAME' はレイヤーだけのフォルダを指す（旧データとの互換）

// レイヤー管理用の型定義
export interface Layer {
  id: string
  name: string
  visible: boolean
  locked: boolean
  objectId: string
  type: NodeType
  // ツリー構造用
  parentId?: string | null
  children?: string[] // 子レイヤーのID配列
  expanded?: boolean // グループの展開状態
  isAutoNamed?: boolean // 名前を自動で付けたか（中の文字に合わせて更新してよい）
}

// ショートカット関連の型定義
export type ShortcutCategory = 'tools' | 'edit' | 'select' | 'view' | 'arrange' | 'group'

export interface ShortcutModifiers {
  ctrl?: boolean
  meta?: boolean // Cmd on Mac
  shift?: boolean
  alt?: boolean
}

export interface ShortcutConfig {
  id: string
  action: string // アクション識別子
  defaultKey: string // デフォルトのキー
  customKey?: string // ユーザーカスタムのキー
  modifiers: ShortcutModifiers
  category: ShortcutCategory
  label: string // 表示名
  description: string // 説明
}

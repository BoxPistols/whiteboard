import type { ShortcutConfig } from '@/types'

// デフォルトのショートカット設定
export const DEFAULT_SHORTCUTS: ShortcutConfig[] = [
  // ツール系
  {
    id: 'tool-select',
    action: 'setTool:select',
    defaultKey: 'v',
    modifiers: {},
    category: 'tools',
    label: '選択ツール',
    description: 'オブジェクトを選択・移動',
  },
  {
    id: 'tool-rectangle',
    action: 'setTool:rectangle',
    defaultKey: 'r',
    modifiers: {},
    category: 'tools',
    label: '矩形ツール',
    description: '四角形を描画',
  },
  {
    id: 'tool-circle',
    action: 'setTool:circle',
    defaultKey: 'o',
    modifiers: {},
    category: 'tools',
    label: '楕円ツール',
    description: '円・楕円を描画',
  },
  {
    id: 'tool-line',
    action: 'setTool:line',
    defaultKey: 'l',
    modifiers: {},
    category: 'tools',
    label: '線ツール',
    description: '直線を描画',
  },
  {
    id: 'tool-arrow',
    action: 'setTool:arrow',
    defaultKey: 'l',
    modifiers: { shift: true },
    category: 'tools',
    label: '矢印ツール',
    description: '矢印付きの線を描画',
  },
  {
    id: 'tool-text',
    action: 'setTool:text',
    defaultKey: 't',
    modifiers: {},
    category: 'tools',
    label: 'テキストツール',
    description: 'テキストを追加',
  },
  {
    id: 'tool-pencil',
    action: 'setTool:pencil',
    defaultKey: 'p',
    modifiers: {},
    category: 'tools',
    label: 'ペンシルツール',
    description: '自由に描画',
  },
  {
    id: 'tool-sticky',
    action: 'setTool:sticky',
    defaultKey: 's',
    modifiers: {},
    category: 'tools',
    label: '付箋ツール',
    description: '付箋を追加',
  },
  {
    id: 'tool-scale',
    action: 'toggleScaleMode',
    defaultKey: 'k',
    modifiers: {},
    category: 'tools',
    label: '拡大縮小',
    description: '線幅・文字・矢じりも含めて比例で拡大縮小',
  },

  // 編集系
  {
    id: 'edit-undo',
    action: 'undo',
    defaultKey: 'z',
    modifiers: { meta: true },
    category: 'edit',
    label: '元に戻す',
    description: '直前の操作を元に戻す',
  },
  {
    id: 'edit-redo',
    action: 'redo',
    defaultKey: 'z',
    modifiers: { meta: true, shift: true },
    category: 'edit',
    label: 'やり直し',
    description: '元に戻した操作をやり直す',
  },
  {
    id: 'edit-copy',
    action: 'copy',
    defaultKey: 'c',
    modifiers: { meta: true },
    category: 'edit',
    label: 'コピー',
    description: '選択オブジェクトをコピー',
  },
  {
    id: 'edit-paste',
    action: 'paste',
    defaultKey: 'v',
    modifiers: { meta: true },
    category: 'edit',
    label: 'ペースト',
    description: 'クリップボードから貼り付け',
  },
  {
    id: 'edit-paste-in-place',
    action: 'pasteInPlace',
    defaultKey: 'v',
    modifiers: { meta: true, shift: true },
    category: 'edit',
    label: 'その場に貼り付け',
    description: '元の座標そのままで貼り付け (⌘⇧V)',
  },
  {
    id: 'edit-duplicate',
    action: 'duplicate',
    defaultKey: 'd',
    modifiers: { meta: true },
    category: 'edit',
    label: '複製',
    description: '選択オブジェクトを複製',
  },
  {
    id: 'edit-select-all',
    action: 'selectAll',
    defaultKey: 'a',
    modifiers: { meta: true },
    category: 'edit',
    label: '全選択',
    description: 'すべてのオブジェクトを選択',
  },
  {
    id: 'edit-delete',
    action: 'delete',
    defaultKey: 'backspace',
    modifiers: {},
    category: 'edit',
    label: '削除',
    description: '選択オブジェクトを削除 (Backspace / Delete)',
  },
  {
    id: 'edit-deselect',
    action: 'deselect',
    defaultKey: 'escape',
    modifiers: {},
    category: 'edit',
    label: '選択解除',
    description: '選択を解除 (Esc)',
  },
  // 矢印キー移動（ナッジ）
  {
    id: 'nudge-up',
    action: 'nudge:up',
    defaultKey: 'arrowup',
    modifiers: {},
    category: 'edit',
    label: '上へ移動',
    description: '選択オブジェクトを上へ1px移動',
  },
  {
    id: 'nudge-down',
    action: 'nudge:down',
    defaultKey: 'arrowdown',
    modifiers: {},
    category: 'edit',
    label: '下へ移動',
    description: '選択オブジェクトを下へ1px移動',
  },
  {
    id: 'nudge-left',
    action: 'nudge:left',
    defaultKey: 'arrowleft',
    modifiers: {},
    category: 'edit',
    label: '左へ移動',
    description: '選択オブジェクトを左へ1px移動',
  },
  {
    id: 'nudge-right',
    action: 'nudge:right',
    defaultKey: 'arrowright',
    modifiers: {},
    category: 'edit',
    label: '右へ移動',
    description: '選択オブジェクトを右へ1px移動',
  },
  {
    id: 'nudge-up-big',
    action: 'nudge:up:big',
    defaultKey: 'arrowup',
    modifiers: { shift: true },
    category: 'edit',
    label: '上へ大きく移動',
    description: '選択オブジェクトを上へナッジ量移動',
  },
  {
    id: 'nudge-down-big',
    action: 'nudge:down:big',
    defaultKey: 'arrowdown',
    modifiers: { shift: true },
    category: 'edit',
    label: '下へ大きく移動',
    description: '選択オブジェクトを下へナッジ量移動',
  },
  {
    id: 'nudge-left-big',
    action: 'nudge:left:big',
    defaultKey: 'arrowleft',
    modifiers: { shift: true },
    category: 'edit',
    label: '左へ大きく移動',
    description: '選択オブジェクトを左へナッジ量移動',
  },
  {
    id: 'nudge-right-big',
    action: 'nudge:right:big',
    defaultKey: 'arrowright',
    modifiers: { shift: true },
    category: 'edit',
    label: '右へ大きく移動',
    description: '選択オブジェクトを右へナッジ量移動',
  },

  // グループ系
  {
    id: 'group-create',
    action: 'group',
    defaultKey: 'g',
    modifiers: { meta: true },
    category: 'group',
    label: 'グループ化',
    description: '選択オブジェクトをグループ化',
  },
  {
    id: 'group-ungroup',
    action: 'ungroup',
    defaultKey: 'g',
    modifiers: { meta: true, shift: true },
    category: 'group',
    label: 'グループ解除',
    description: 'グループを解除',
  },
  {
    id: 'component-create',
    action: 'createComponent',
    defaultKey: 'k',
    modifiers: { meta: true, alt: true },
    category: 'group',
    label: 'コンポーネントにする',
    description: '選択した要素を再利用できる部品として登録',
  },

  // 配置系
  {
    id: 'arrange-front',
    action: 'bringToFront',
    defaultKey: '}',
    modifiers: { shift: true },
    category: 'arrange',
    label: '最前面へ',
    description: 'オブジェクトを最前面に移動 (Shift+])',
  },
  {
    id: 'arrange-back',
    action: 'sendToBack',
    defaultKey: '{',
    modifiers: { shift: true },
    category: 'arrange',
    label: '最背面へ',
    description: 'オブジェクトを最背面に移動 (Shift+[)',
  },
  {
    id: 'arrange-forward',
    action: 'bringForward',
    defaultKey: ']',
    modifiers: {},
    category: 'arrange',
    label: '前面へ',
    description: 'オブジェクトを1レベル前面に移動',
  },
  {
    id: 'arrange-backward',
    action: 'sendBackward',
    defaultKey: '[',
    modifiers: {},
    category: 'arrange',
    label: '背面へ',
    description: 'オブジェクトを1レベル背面に移動',
  },

  // 表示/ズーム系
  {
    id: 'view-resetView',
    action: 'resetView',
    defaultKey: '0',
    modifiers: { meta: true },
    category: 'view',
    label: '初期表示',
    description: 'ズーム100%、位置リセット、全体俯瞰',
  },
  {
    id: 'view-zoom100',
    action: 'resetZoom',
    defaultKey: '0',
    modifiers: { shift: true },
    category: 'view',
    label: '100%表示',
    description: 'ズームを100%にリセット',
  },
  {
    id: 'view-zoom-in',
    action: 'zoomIn',
    defaultKey: '=',
    modifiers: { meta: true },
    category: 'view',
    label: 'ズームイン',
    description: '25%拡大 (⌘=)',
  },
  {
    id: 'view-zoom-out',
    action: 'zoomOut',
    defaultKey: '-',
    modifiers: { meta: true },
    category: 'view',
    label: 'ズームアウト',
    description: '25%縮小 (⌘-)',
  },
  {
    id: 'view-zoomFit',
    action: 'zoomToFit',
    defaultKey: '1',
    modifiers: { shift: true },
    category: 'view',
    label: '全体表示',
    description: 'すべてのオブジェクトが見えるようにズーム',
  },
  {
    id: 'view-zoomSelection',
    action: 'zoomToSelection',
    defaultKey: '2',
    modifiers: { shift: true },
    category: 'view',
    label: '選択範囲にズーム',
    description: '選択オブジェクトにフォーカス',
  },
  {
    id: 'view-shortcuts',
    action: 'showShortcuts',
    defaultKey: '/',
    modifiers: { meta: true, shift: true },
    category: 'view',
    label: 'ショートカット一覧',
    description: 'ショートカットキーの一覧を表示',
  },
]

// カテゴリの表示名
export const CATEGORY_LABELS: Record<string, string> = {
  tools: 'ツール',
  edit: '編集',
  group: 'グループ',
  arrange: '配置',
  view: '表示',
}

// キーの表示名マッピング
export const KEY_DISPLAY_NAMES: Record<string, string> = {
  backspace: 'Backspace',
  delete: 'Delete',
  ' ': 'Space',
  arrowup: '↑',
  arrowdown: '↓',
  arrowleft: '←',
  arrowright: '→',
  enter: 'Enter',
  escape: 'Esc',
  tab: 'Tab',
}

// ショートカットの表示文字列を生成
export function formatShortcut(shortcut: ShortcutConfig): string {
  const parts: string[] = []

  if (shortcut.modifiers.meta) {
    parts.push('⌘')
  }
  if (shortcut.modifiers.ctrl) {
    parts.push('Ctrl')
  }
  if (shortcut.modifiers.alt) {
    parts.push('Alt')
  }
  if (shortcut.modifiers.shift) {
    parts.push('⇧')
  }

  const key = shortcut.customKey || shortcut.defaultKey
  const displayKey = KEY_DISPLAY_NAMES[key.toLowerCase()] || key.toUpperCase()
  parts.push(displayKey)

  return parts.join(' + ')
}

// キーイベントがショートカットにマッチするかチェック
export function matchesShortcut(e: KeyboardEvent, shortcut: ShortcutConfig): boolean {
  const key = shortcut.customKey || shortcut.defaultKey

  // e.codeを使用して物理キーをチェック（Shift+数字で特殊文字になる問題を回避）
  // 数字キーの場合: e.code = "Digit0", "Digit1" など
  // 文字キーの場合: e.code = "KeyV", "KeyC" など
  let keyMatches = false

  if (/^[0-9]$/.test(key)) {
    // 数字キーの場合はe.codeでチェック
    keyMatches = e.code === `Digit${key}`
  } else if (/^[a-zA-Z]$/.test(key)) {
    // アルファベットキーの場合はe.codeまたはe.keyでチェック
    keyMatches = e.code === `Key${key.toUpperCase()}` || e.key.toLowerCase() === key.toLowerCase()
  } else if (key === 'backspace') {
    // Figma 同様、Backspace と前方 Delete の両方を削除キーとして扱う
    keyMatches = e.key === 'Backspace' || e.key === 'Delete'
  } else {
    // その他のキー（[, ] など）はe.keyでチェック
    keyMatches = e.key.toLowerCase() === key.toLowerCase()
  }

  const metaMatches = shortcut.modifiers.meta ? e.metaKey || e.ctrlKey : !e.metaKey && !e.ctrlKey
  const shiftMatches = shortcut.modifiers.shift ? e.shiftKey : !e.shiftKey
  const altMatches = shortcut.modifiers.alt ? e.altKey : !e.altKey

  return keyMatches && metaMatches && shiftMatches && altMatches
}

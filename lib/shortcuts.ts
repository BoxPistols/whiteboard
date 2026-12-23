import type { ShortcutCategory, ShortcutConfig, ShortcutModifiers } from '@/types'
import { isMac } from './dom/platform'

type Definition = [
  id: string,
  action: string,
  key: string,
  modifiers: string,
  label: string,
  description: string,
]

const MODIFIER_NAMES = ['ctrl', 'meta', 'shift', 'alt'] as const

const toModifiers = (names: string): ShortcutModifiers =>
  Object.fromEntries(MODIFIER_NAMES.filter((m) => names.includes(m)).map((m) => [m, true]))

const define = (category: ShortcutCategory, definitions: Definition[]): ShortcutConfig[] =>
  definitions.map(([id, action, defaultKey, modifiers, label, description]) => ({
    id,
    action,
    defaultKey,
    modifiers: toModifiers(modifiers),
    category,
    label,
    description,
  }))

// キー操作の一覧。meta は、Mac では ⌘、それ以外では Ctrl を指す。
// id は、利用者が変えたキーを覚えておくために使うため、変えないこと
export const DEFAULT_SHORTCUTS: ShortcutConfig[] = [
  ...define('tools', [
    ['tool-select', 'setTool:select', 'v', '', '選択', '要素を選んで動かす'],
    ['tool-hand', 'setTool:hand', 'h', '', '手のひら', '画面を動かす（Space を押しながらでも可）'],
    ['tool-sticky', 'setTool:sticky', 's', '', '付箋', '付箋を貼る'],
    ['tool-rectangle', 'setTool:rectangle', 'r', '', '四角', '四角形を描く'],
    ['tool-circle', 'setTool:circle', 'o', '', '丸', '円を描く'],
    ['tool-diamond', 'setTool:diamond', 'd', '', 'ひし形', 'ひし形を描く'],
    ['tool-triangle', 'setTool:triangle', 'g', '', '三角', '三角形を描く'],
    ['tool-arrow', 'setTool:arrow', 'l', 'shift', '矢印', '矢印を引く。図形につながる'],
    ['tool-line', 'setTool:line', 'l', '', '線', '線を引く。図形につながる'],
    ['tool-text', 'setTool:text', 't', '', '文字', '文字を書く'],
    ['tool-pencil', 'setTool:pencil', 'p', '', 'ペン', '自由に描く'],
    ['tool-eraser', 'setTool:eraser', 'e', '', '消しゴム', 'なぞった要素を消す'],
    ['tool-frame', 'setTool:frame', 'f', '', 'フレーム', '中の要素と一緒に動く枠を作る'],
    ['tool-scale', 'toggleScaleMode', 'k', '', '拡大縮小', '線の太さや文字も含めて、比例で変える'],
  ]),
  ...define('edit', [
    ['edit-undo', 'undo', 'z', 'meta', '元に戻す', '直前の操作を取り消す'],
    ['edit-redo', 'redo', 'z', 'meta shift', 'やり直す', '取り消した操作をもう一度行う'],
    ['edit-cut', 'cut', 'x', 'meta', '切り取り', '選んだ要素を切り取る'],
    ['edit-copy', 'copy', 'c', 'meta', 'コピー', '選んだ要素をコピーする'],
    ['edit-paste', 'paste', 'v', 'meta', '貼り付け', 'ポインターの位置に貼り付ける'],
    [
      'edit-paste-in-place',
      'pasteInPlace',
      'v',
      'meta shift',
      '同じ位置に貼り付け',
      '元の座標に貼り付ける',
    ],
    ['edit-duplicate', 'duplicate', 'd', 'meta', '複製', '続けて押すと、同じ間隔で並ぶ'],
    ['edit-delete', 'delete', 'backspace', '', '削除', '選んだ要素を消す'],
    ['edit-select-all', 'selectAll', 'a', 'meta', 'すべて選択', 'ボードの要素をすべて選ぶ'],
    [
      'edit-deselect',
      'deselect',
      'escape',
      '',
      'やめる・選択解除',
      '操作の中止、ツールの解除、選択の解除',
    ],
    [
      'edit-open',
      'openSelection',
      'enter',
      '',
      '中へ入る・文字を書く',
      'グループの中や、図形の文字を編集する',
    ],
    [
      'edit-close',
      'closeSelection',
      'enter',
      'shift',
      '外へ出る',
      '1つ外側のグループやフレームを選ぶ',
    ],
    ['edit-next', 'selectNext', 'tab', '', '次の要素を選ぶ', '同じ階層の次の要素へ移る'],
    [
      'edit-previous',
      'selectPrevious',
      'tab',
      'shift',
      '前の要素を選ぶ',
      '同じ階層の前の要素へ移る',
    ],
    ['nudge-up', 'nudge:up', 'arrowup', '', '上へ動かす', '1px 動かす'],
    ['nudge-down', 'nudge:down', 'arrowdown', '', '下へ動かす', '1px 動かす'],
    ['nudge-left', 'nudge:left', 'arrowleft', '', '左へ動かす', '1px 動かす'],
    ['nudge-right', 'nudge:right', 'arrowright', '', '右へ動かす', '1px 動かす'],
    ['nudge-up-big', 'nudge:up:big', 'arrowup', 'shift', '上へ大きく動かす', '設定した幅で動かす'],
    [
      'nudge-down-big',
      'nudge:down:big',
      'arrowdown',
      'shift',
      '下へ大きく動かす',
      '設定した幅で動かす',
    ],
    [
      'nudge-left-big',
      'nudge:left:big',
      'arrowleft',
      'shift',
      '左へ大きく動かす',
      '設定した幅で動かす',
    ],
    [
      'nudge-right-big',
      'nudge:right:big',
      'arrowright',
      'shift',
      '右へ大きく動かす',
      '設定した幅で動かす',
    ],
  ]),
  ...define('group', [
    ['group-create', 'group', 'g', 'meta', 'グループにする', '選んだ要素をまとめる'],
    ['group-ungroup', 'ungroup', 'g', 'meta shift', 'グループを解除', 'グループをほどく'],
    [
      'frame-selection',
      'frameSelection',
      'g',
      'meta alt',
      'フレームで囲む',
      '選んだ要素を囲む枠を作る',
    ],
    [
      'frame-layout',
      'autoLayout',
      'a',
      'shift',
      '自動で並べる',
      '中の要素を、同じ間隔で並べ続ける',
    ],
    [
      'component-create',
      'createComponent',
      'k',
      'meta alt',
      '部品にする',
      '選んだ要素を、使い回せる部品にする',
    ],
  ]),
  ...define('arrange', [
    ['arrange-front', 'bringToFront', '}', 'shift', '最前面へ', 'いちばん手前に出す'],
    ['arrange-forward', 'bringForward', ']', '', '前面へ', '1つ手前に出す'],
    ['arrange-backward', 'sendBackward', '[', '', '背面へ', '1つ奥へ送る'],
    ['arrange-back', 'sendToBack', '{', 'shift', '最背面へ', 'いちばん奥へ送る'],
    ['arrange-lock', 'lock', 'l', 'meta shift', 'ロック', '選んだ要素を動かないようにする'],
    ['arrange-hide', 'hide', 'h', 'meta shift', '隠す', '選んだ要素を見えなくする'],
  ]),
  ...define('view', [
    ['view-zoom-in', 'zoomIn', '=', 'meta', '拡大', '1段階大きく表示する'],
    ['view-zoom-out', 'zoomOut', '-', 'meta', '縮小', '1段階小さく表示する'],
    ['view-zoom100', 'resetZoom', '0', 'meta', '100%で表示', '実寸で表示する'],
    ['view-zoomFit', 'zoomToFit', '1', 'shift', '全体を表示', 'すべての要素が見えるようにする'],
    [
      'view-zoomSelection',
      'zoomToSelection',
      '2',
      'shift',
      '選択範囲を表示',
      '選んだ要素を画面いっぱいに見る',
    ],
    [
      'view-panels',
      'togglePanels',
      '\\',
      'meta',
      'パネルの表示・非表示',
      '左右のパネルをまとめて切り替える',
    ],
    ['view-shortcuts', 'showShortcuts', '?', 'shift', 'ショートカット一覧', 'キー操作の一覧を開く'],
  ]),
]

// ほかのツールに慣れた人のために、一覧には出さずに受け付けるキー
const ALIASES: ShortcutConfig[] = define('tools', [
  ['alias-arrow', 'setTool:arrow', 'a', '', '', ''],
  ['alias-sticky', 'setTool:sticky', 'n', '', '', ''],
  ['alias-redo', 'redo', 'y', 'meta', '', ''],
  ['alias-zoom100', 'resetZoom', '0', 'shift', '', ''],
  ['alias-shortcuts', 'showShortcuts', '/', 'meta shift', '', ''],
])

export const CATEGORY_LABELS: Record<ShortcutCategory, string> = {
  tools: 'ツール',
  edit: '編集',
  group: 'まとめる',
  arrange: '重なりと状態',
  view: '表示',
}

const KEY_DISPLAY_NAMES: Record<string, string> = {
  backspace: 'Delete',
  ' ': 'Space',
  arrowup: '↑',
  arrowdown: '↓',
  arrowleft: '←',
  arrowright: '→',
  enter: 'Enter',
  escape: 'Esc',
  tab: 'Tab',
  '=': '+',
  '-': '−',
  '{': '[',
  '}': ']',
}
// 記号そのものを打つために Shift が要るキー。画面では Shift を重ねて書かない
const SHIFTED_KEYS = new Set(['?'])

const keyOf = ({ customKey, defaultKey }: ShortcutConfig): string => customKey || defaultKey

// キーの組み合わせを、1つずつの表示に分ける（Mac では記号、それ以外では Ctrl などの名前）
export const getShortcutKeys = (shortcut: ShortcutConfig): string[] => {
  const { ctrl, meta, shift, alt } = shortcut.modifiers
  const key = keyOf(shortcut)
  const names = isMac()
    ? { ctrl: '⌃', alt: '⌥', shift: '⇧', meta: '⌘' }
    : { ctrl: 'Ctrl', alt: 'Alt', shift: 'Shift', meta: 'Ctrl' }
  return [
    ...(ctrl && !(meta && !isMac()) ? [names.ctrl] : []),
    ...(meta && !isMac() ? [names.meta] : []),
    ...(alt ? [names.alt] : []),
    ...(shift && !SHIFTED_KEYS.has(key) ? [names.shift] : []),
    ...(meta && isMac() ? [names.meta] : []),
    KEY_DISPLAY_NAMES[key.toLowerCase()] ?? key.toUpperCase(),
  ]
}

export const formatShortcut = (shortcut: ShortcutConfig): string =>
  getShortcutKeys(shortcut).join(isMac() ? '' : '+')

// 拡大のキー。日本語配列では「+」が Shift+; にあるため、Shift の有無や位置の違いを問わず受け付ける
const isPlusKey = ({ key }: KeyboardEvent): boolean => ['=', '+', ';'].includes(key)

// 押されたキーが、ショートカットに当てはまるか
export function matchesShortcut(e: KeyboardEvent, shortcut: ShortcutConfig): boolean {
  const { modifiers } = shortcut
  const key = keyOf(shortcut)
  const isMetaMatch = modifiers.meta ? e.metaKey || e.ctrlKey : !e.metaKey && !e.ctrlKey
  const isAltMatch = !!modifiers.alt === e.altKey
  if (!isMetaMatch || !isAltMatch) return false
  if (key === '=' && modifiers.meta && !modifiers.shift) return isPlusKey(e)
  if (!!modifiers.shift !== e.shiftKey) return false

  // Shift や Option を押すと入力される文字が変わるため、数字と英字は物理的なキーの位置でも調べる
  if (/^[0-9]$/.test(key)) return e.code === `Digit${key}`
  if (/^[a-z]$/i.test(key)) {
    return e.code === `Key${key.toUpperCase()}` || e.key.toLowerCase() === key.toLowerCase()
  }
  // Backspace と Delete は、どちらも削除に使う
  if (key === 'backspace') return e.key === 'Backspace' || e.key === 'Delete'
  // JIS 配列の Mac では、¥ キーが円記号を入力する
  if (key === '\\') return ['\\', '¥', '|'].includes(e.key) || e.code === 'IntlYen'
  return e.key.toLowerCase() === key.toLowerCase()
}

// 押されたキーに割り当てられた操作を探す
export const findShortcutAction = (e: KeyboardEvent, shortcuts: ShortcutConfig[]): string | null =>
  (shortcuts.find((s) => matchesShortcut(e, s)) ?? ALIASES.find((s) => matchesShortcut(e, s)))
    ?.action ?? null

// 操作に割り当てられたキーを、画面に出す形で返す
export const getShortcutLabel = (action: string, shortcuts: ShortcutConfig[]): string => {
  const shortcut = shortcuts.find((s) => s.action === action)
  return shortcut ? formatShortcut(shortcut) : ''
}

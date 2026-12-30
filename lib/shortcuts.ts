import type { ShortcutCategory, ShortcutConfig, ShortcutModifiers } from '@/types'
import { isMac } from './dom/platform'
import { HELP_LABELS } from './editor/labels'

type Definition = [
  id: string,
  action: string,
  key: string,
  modifiers: string,
  label: string,
  description: string,
]

// 押さえておくキー。meta は、Mac では ⌘、それ以外では Ctrl を指す
export type Modifier = 'meta' | 'shift' | 'alt'

// 画面に並べる順と、その表示（Mac では記号、それ以外では Ctrl などの名前）
const MAC_MODIFIERS: [Modifier, string][] = [
  ['alt', '⌥'],
  ['shift', '⇧'],
  ['meta', '⌘'],
]
const OTHER_MODIFIERS: [Modifier, string][] = [
  ['meta', 'Ctrl'],
  ['alt', 'Alt'],
  ['shift', 'Shift'],
]

const toModifiers = (isHeld: (modifier: Modifier) => boolean): ShortcutModifiers =>
  Object.fromEntries(MAC_MODIFIERS.filter(([m]) => isHeld(m)).map(([m]) => [m, true]))

const define = (category: ShortcutCategory, definitions: Definition[]): ShortcutConfig[] =>
  definitions.map(([id, action, defaultKey, modifiers, label, description]) => ({
    id,
    action,
    defaultKey,
    modifiers: toModifiers((m) => modifiers.includes(m)),
    category,
    label,
    description,
  }))

// キー操作の一覧。id は、利用者が変えたキーを覚えておくために使うため、変えないこと
export const DEFAULT_SHORTCUTS: ShortcutConfig[] = [
  ...define('tools', [
    ['tool-select', 'setTool:select', 'v', '', '選択', '要素を選んで動かす'],
    ['tool-hand', 'setTool:hand', 'h', '', '手のひら', '画面を動かす（Space を押しながらでも可）'],
    ['tool-sticky', 'setTool:sticky', 's', '', '付箋', '付箋を貼る'],
    ['tool-rectangle', 'setTool:rectangle', 'r', '', '四角', '四角を描く'],
    ['tool-circle', 'setTool:circle', 'o', '', '丸', '丸を描く'],
    ['tool-diamond', 'setTool:diamond', 'd', '', 'ひし形', 'ひし形を描く'],
    ['tool-triangle', 'setTool:triangle', 'g', '', '三角', '三角を描く'],
    ['tool-mosaic', 'setTool:mosaic', 'm', '', 'モザイク', '囲んだ所の、下にあるものをぼかす'],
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
    [
      'edit-copy-image',
      'copyAsImage',
      'c',
      'meta shift',
      '画像としてコピー',
      '選んだ要素を、ほかのアプリに貼れる画像にする',
    ],
    ['edit-paste', 'paste', 'v', 'meta', '貼り付け', 'ポインターの位置に貼り付ける'],
    [
      'edit-paste-in-place',
      'pasteInPlace',
      'v',
      'meta shift',
      '同じ位置に貼る',
      '元の座標に貼り付ける',
    ],
    ['edit-duplicate', 'duplicate', 'd', 'meta', '複製', '続けて押すと、同じ間隔で並ぶ'],
    ['edit-delete', 'delete', 'backspace', '', '削除', '選んだ要素を消す'],
    ['edit-save', 'save', 's', 'meta', '保存', 'すぐに保存する（ふだんは自動で保存）'],
    ['edit-bold', 'toggleBold', 'b', 'meta', '太字', '文字を太くする。もう一度押すと戻る'],
  ]),
  ...define('select', [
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
      '文字を書く・中へ入る',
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
    [
      'focus-bar',
      'focusSelectionBar',
      'f10',
      'alt',
      '操作バーへ移る',
      '選んだ要素の色や線を変える。←→ で移り、Esc で戻る',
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
    ['arrange-front', 'bringToFront', ']', 'shift', '最前面へ', 'いちばん手前に出す'],
    ['arrange-forward', 'bringForward', ']', '', '前面へ', '1つ手前に出す'],
    ['arrange-backward', 'sendBackward', '[', '', '背面へ', '1つ奥へ送る'],
    ['arrange-back', 'sendToBack', '[', 'shift', '最背面へ', 'いちばん奥へ送る'],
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
    ['view-shortcuts', 'showShortcuts', '?', 'shift', HELP_LABELS.open, 'この画面を開く'],
  ]),
]

// ほかのツールに慣れた人のために、一覧には出さずに受け付けるキー
const ALIASES: ShortcutConfig[] = define('tools', [
  ['alias-arrow', 'setTool:arrow', 'a', '', '', ''],
  ['alias-sticky', 'setTool:sticky', 'n', '', '', ''],
  ['alias-redo', 'redo', 'y', 'meta', '', ''],
  ['alias-zoom100', 'resetZoom', '0', 'shift', '', ''],
  // ⇧⌘/ は、環境によって「/」とも「?」とも届く
  ['alias-shortcuts', 'showShortcuts', '/', 'meta shift', '', ''],
  ['alias-shortcuts-shifted', 'showShortcuts', '?', 'meta shift', '', ''],
  ['alias-forward', 'bringForward', ']', 'meta', '', ''],
  ['alias-backward', 'sendBackward', '[', 'meta', '', ''],
  ['alias-front', 'bringToFront', ']', 'meta alt', '', ''],
  ['alias-back', 'sendToBack', '[', 'meta alt', '', ''],
  // Mac のブラウザでは「戻る・進む」になり、ボードから離れてしまうため、受け取って何もしない
  ['alias-history-back', 'none', 'arrowleft', 'meta', '', ''],
  ['alias-history-forward', 'none', 'arrowright', 'meta', '', ''],
])

export const CATEGORY_LABELS: Record<ShortcutCategory, string> = {
  tools: 'ツール',
  edit: '編集',
  select: '選ぶ・動かす',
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
  home: 'Home',
  end: 'End',
  pageup: 'PageUp',
  pagedown: 'PageDown',
  '-': '−',
}
// 記号そのものを打つために Shift が要るキー。画面では Shift を重ねて書かない
const SHIFTED_KEYS = new Set(['?'])

// 角かっこのキーから届く文字と、刻印の文字。Shift では波かっこ、Mac の Option では引用符になる。
// 配列によって場所が違うため、キーの位置（e.code）では見分けられない
const BRACKETS: Record<string, string> = {
  '{': '[',
  '“': '[',
  '”': '[',
  '}': ']',
  '‘': ']',
  '’': ']',
}
const toPrintedKey = (key: string): string => BRACKETS[key] ?? key.toLowerCase()

const keyOf = ({ customKey, defaultKey }: ShortcutConfig): string =>
  toPrintedKey(customKey || defaultKey)

// 拡大のはじめのキー（⌘ と「=」）か。画面には「+」と書く。
// 日本語配列では「+」が Shift+; にあるため、Shift の有無や位置の違いを問わず受け付ける
const isPlusShortcut = (shortcut: ShortcutConfig): boolean =>
  keyOf(shortcut) === '=' && !!shortcut.modifiers.meta && !shortcut.modifiers.shift
const PLUS_KEYS = new Set(['=', '+', ';'])

// 押さえておくキーの表示
export const getModifierKeys = (modifiers: ShortcutModifiers): string[] =>
  (isMac() ? MAC_MODIFIERS : OTHER_MODIFIERS).filter(([m]) => modifiers[m]).map(([, name]) => name)

// キーの組み合わせを、1つずつの表示に分ける
export const getShortcutKeys = (shortcut: ShortcutConfig): string[] => {
  const key = keyOf(shortcut)
  const { modifiers } = shortcut
  const name = isPlusShortcut(shortcut) ? '+' : KEY_DISPLAY_NAMES[key]
  return [
    ...getModifierKeys(SHIFTED_KEYS.has(key) ? { ...modifiers, shift: false } : modifiers),
    name ?? key.toUpperCase(),
  ]
}

export const formatShortcut = (shortcut: ShortcutConfig): string =>
  getShortcutKeys(shortcut).join(isMac() ? '' : '+')

// 押された英字。並びはキーボードによって違うため、打った文字で見る。
// 文字からは分からないとき（かな入力や、Mac の Option で変わったとき）だけ、キーの位置から求める
const letterFromEvent = ({ key, code, altKey }: KeyboardEvent): string | undefined => {
  if (/^[a-z]$/i.test(key)) return key.toLowerCase()
  const isSymbolKey = /^[!-~]$/.test(key) && !altKey
  return isSymbolKey ? undefined : /^Key([A-Z])$/.exec(code)?.[1].toLowerCase()
}

// 押されたキーが、ショートカットに当てはまるか
export function matchesShortcut(e: KeyboardEvent, shortcut: ShortcutConfig): boolean {
  const { modifiers } = shortcut
  const key = keyOf(shortcut)
  const isMetaMatch = modifiers.meta ? e.metaKey || e.ctrlKey : !e.metaKey && !e.ctrlKey
  const isAltMatch = !!modifiers.alt === e.altKey
  if (!isMetaMatch || !isAltMatch) return false
  if (isPlusShortcut(shortcut)) return PLUS_KEYS.has(e.key)
  if (!!modifiers.shift !== e.shiftKey) return false

  if (/^[a-z]$/.test(key)) return letterFromEvent(e) === key
  // Shift や Option を押すと入力される文字が変わるため、数字はキーの位置でも調べる
  if (/^[0-9]$/.test(key)) return e.code === `Digit${key}` || e.key === key
  // Backspace と Delete は、どちらも削除に使う
  if (key === 'backspace') return e.key === 'Backspace' || e.key === 'Delete'
  // JIS 配列の Mac では、¥ キーが円記号を入力する
  if (key === '\\') return ['\\', '¥', '|'].includes(e.key) || e.code === 'IntlYen'
  return toPrintedKey(e.key) === key
}

// 文字を入力しないキーのうち、割り当ててよいもの。
// 修飾キーや「英数」「かな」などは、ほかのキーを押す前に触れるため含めない
const NAMED_KEY = /^(Enter|Arrow(Up|Down|Left|Right)|Home|End|Page(Up|Down)|F\d{1,2})$/

const keyFromEvent = (e: KeyboardEvent): string | null => {
  const { key, code } = e
  const character = letterFromEvent(e) ?? /^Digit(\d)$/.exec(code)?.[1]
  if (character) return character
  if (key === 'Backspace' || key === 'Delete') return 'backspace'
  return key.length === 1 || NAMED_KEY.test(key) ? toPrintedKey(key) : null
}

// 押されたキーから、保存する形を作る。割り当てられないキー（修飾キーだけなど）と、
// 日本語の変換中は null
export const shortcutFromEvent = (
  e: KeyboardEvent
): { key: string; modifiers: ShortcutModifiers } | null => {
  if (e.isComposing || e.key === 'Process') return null
  const key = keyFromEvent(e)
  if (!key) return null
  // ⌘ と Ctrl は、押されたときに区別しないため、どちらも meta として保存する
  const held = { meta: e.metaKey || e.ctrlKey, shift: e.shiftKey, alt: e.altKey }
  return { key, modifiers: toModifiers((m) => held[m]) }
}

// 変えられないキー。コピー・切り取り・貼り付けはブラウザが決めたキーで動くため、
// Esc と Tab はキーの変更をやめる操作に使うため、変えると元に戻せない
const FIXED_ACTIONS = /^(copy|cut|paste|deselect|selectNext|selectPrevious|nudge:.+)$/

export const canChangeKey = ({ action }: ShortcutConfig): boolean => !FIXED_ACTIONS.test(action)

// 押されたキーを使っている、ほかの操作の名前を返す
export const findKeyOwner = (
  e: KeyboardEvent,
  shortcuts: ShortcutConfig[],
  id: string
): string | undefined => {
  // Space は、押している間に画面を動かせるキーとして決まっている
  if (e.code === 'Space') return HELP_LABELS.pan
  return shortcuts.find((s) => s.id !== id && matchesShortcut(e, s))?.label
}

// 利用者が変えたキー
export interface CustomKey {
  id: string
  customKey: string
  modifiers: ShortcutModifiers
}

// 利用者が変えたキーを、はじめの一覧に当てはめる
export const applyCustomKeys = (customKeys: CustomKey[]): ShortcutConfig[] =>
  DEFAULT_SHORTCUTS.map((shortcut) => {
    const custom = customKeys.find(({ id }) => id === shortcut.id)
    if (!custom || !canChangeKey(shortcut)) return shortcut
    // 以前は Ctrl を meta と分けて保存していて、変えたキーが効かなかった
    const { ctrl, ...held } = custom.modifiers
    const modifiers = toModifiers((m) => !!held[m] || (m === 'meta' && !!ctrl))
    const changed = { ...shortcut, customKey: custom.customKey, modifiers }
    // はじめと同じキーに戻したら、変えていないものとして扱う
    return formatShortcut(changed) === formatShortcut(shortcut) ? shortcut : changed
  })

// 押されたキーに割り当てられた操作を探す。利用者が変えたキーを、はじめのキーと別名より優先する
export const findShortcutAction = (
  e: KeyboardEvent,
  shortcuts: ShortcutConfig[]
): string | null => {
  const matches = [...shortcuts, ...ALIASES].filter((s) => matchesShortcut(e, s))
  return (matches.find((s) => s.customKey) ?? matches[0])?.action ?? null
}

// 操作に割り当てられたキーを、画面に出す形で返す
export const getShortcutLabel = (action: string, shortcuts: ShortcutConfig[]): string => {
  const shortcut = shortcuts.find((s) => s.action === action)
  return shortcut ? formatShortcut(shortcut) : ''
}

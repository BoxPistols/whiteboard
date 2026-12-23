import { afterEach, describe, it, expect, vi } from 'vitest'
import {
  applyCustomKeys,
  canChangeKey,
  DEFAULT_SHORTCUTS,
  findKeyOwner,
  findShortcutAction,
  getShortcutKeys,
  matchesShortcut,
  shortcutFromEvent,
} from '../shortcuts'

function ev(partial: Partial<KeyboardEvent>): KeyboardEvent {
  return {
    code: '',
    key: '',
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    ...partial,
  } as KeyboardEvent
}

const byAction = (action: string) => {
  const s = DEFAULT_SHORTCUTS.find((x) => x.action === action)
  if (!s) throw new Error(`shortcut not found: ${action}`)
  return s
}

describe('matchesShortcut (Figma shortcut gaps)', () => {
  it('delete matches both Backspace and forward Delete', () => {
    const del = byAction('delete')
    expect(matchesShortcut(ev({ key: 'Backspace' }), del)).toBe(true)
    expect(matchesShortcut(ev({ key: 'Delete' }), del)).toBe(true)
    expect(matchesShortcut(ev({ key: 'x' }), del)).toBe(false)
  })

  it('select-all matches Cmd+A and Ctrl+A, but not bare A', () => {
    const sa = byAction('selectAll')
    expect(matchesShortcut(ev({ code: 'KeyA', key: 'a', metaKey: true }), sa)).toBe(true)
    expect(matchesShortcut(ev({ code: 'KeyA', key: 'a', ctrlKey: true }), sa)).toBe(true)
    expect(matchesShortcut(ev({ code: 'KeyA', key: 'a' }), sa)).toBe(false)
  })

  it('zoom in/out match Cmd+= and Cmd+- but not bare keys', () => {
    const zi = byAction('zoomIn')
    const zo = byAction('zoomOut')
    expect(matchesShortcut(ev({ key: '=', metaKey: true }), zi)).toBe(true)
    expect(matchesShortcut(ev({ key: '-', metaKey: true }), zo)).toBe(true)
    expect(matchesShortcut(ev({ key: '=' }), zi)).toBe(false)
  })

  it('paste (⌘V) and paste-in-place (⌘⇧V) disambiguate on Shift', () => {
    const paste = byAction('paste')
    const pip = byAction('pasteInPlace')
    const cmdV = ev({ code: 'KeyV', key: 'v', metaKey: true })
    const cmdShiftV = ev({ code: 'KeyV', key: 'v', metaKey: true, shiftKey: true })
    expect(matchesShortcut(cmdV, paste)).toBe(true)
    expect(matchesShortcut(cmdV, pip)).toBe(false)
    expect(matchesShortcut(cmdShiftV, pip)).toBe(true)
    expect(matchesShortcut(cmdShiftV, paste)).toBe(false)
  })

  it('deselect matches plain Escape only (no modifier)', () => {
    const d = byAction('deselect')
    expect(matchesShortcut(ev({ key: 'Escape' }), d)).toBe(true)
    expect(matchesShortcut(ev({ key: 'Escape', metaKey: true }), d)).toBe(false)
    expect(matchesShortcut(ev({ key: 'Escape', shiftKey: true }), d)).toBe(false)
  })
})

const MAC_USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'
const pretendMac = () => vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(MAC_USER_AGENT)

afterEach(() => vi.restoreAllMocks())

// 押したキーを、四角の新しいキーにする
const recordOn = (e: KeyboardEvent) => {
  const pressed = shortcutFromEvent(e)
  if (!pressed) throw new Error('キーとして受け付けられなかった')
  const { id } = byAction('setTool:rectangle')
  const shortcuts = applyCustomKeys([{ id, customKey: pressed.key, modifiers: pressed.modifiers }])
  return { shortcuts, changed: shortcuts.find((s) => s.id === id)! }
}

describe('shortcutFromEvent', () => {
  // 押したときと同じイベントで、もう一度当てはまること
  it.each<[string, Partial<KeyboardEvent>, string[]]>([
    ['英字', { key: 'j', code: 'KeyJ' }, ['J']],
    ['CapsLock 中の英字', { key: 'J', code: 'KeyJ' }, ['J']],
    ['Shift＋英字', { key: 'J', code: 'KeyJ', shiftKey: true }, ['Shift', 'J']],
    ['Ctrl＋英字', { key: 'j', code: 'KeyJ', ctrlKey: true }, ['Ctrl', 'J']],
    ['かな入力の英字キー', { key: 'ま', code: 'KeyJ' }, ['J']],
    ['数字', { key: '5', code: 'Digit5' }, ['5']],
    ['テンキーの数字', { key: '5', code: 'Numpad5' }, ['5']],
    ['Shift＋数字（US）', { key: '%', code: 'Digit5', shiftKey: true }, ['Shift', '5']],
    ['Shift＋数字（JIS）', { key: '"', code: 'Digit2', shiftKey: true }, ['Shift', '2']],
    ['記号', { key: ';', code: 'Semicolon' }, [';']],
    ['Shift＋記号（US）', { key: ':', code: 'Semicolon', shiftKey: true }, ['Shift', ':']],
    ['Shift＋記号（JIS）', { key: '+', code: 'Semicolon', shiftKey: true }, ['Shift', '+']],
    ['Shift＋-（JIS）', { key: '=', code: 'Minus', shiftKey: true }, ['Shift', '=']],
    ['JIS だけの位置の記号', { key: '@', code: 'BracketLeft' }, ['@']],
    ['JIS の ¥', { key: '¥', code: 'IntlYen' }, ['¥']],
    ['JIS の ろ', { key: '_', code: 'IntlRo', shiftKey: true }, ['Shift', '_']],
    ['Backspace', { key: 'Backspace', code: 'Backspace', shiftKey: true }, ['Shift', 'Delete']],
    ['Delete', { key: 'Delete', code: 'Delete', altKey: true }, ['Alt', 'Delete']],
    ['矢印', { key: 'ArrowUp', code: 'ArrowUp', ctrlKey: true }, ['Ctrl', '↑']],
    ['Enter', { key: 'Enter', code: 'Enter', ctrlKey: true }, ['Ctrl', 'Enter']],
    ['F2', { key: 'F2', code: 'F2' }, ['F2']],
  ])('%s: 変えたキーがそのまま効く', (_, press, keys) => {
    const { shortcuts, changed } = recordOn(ev(press))
    expect(matchesShortcut(ev(press), changed)).toBe(true)
    expect(findShortcutAction(ev(press), shortcuts)).toBe('setTool:rectangle')
    expect(getShortcutKeys(changed)).toEqual(keys)
  })

  it.each<[string, Partial<KeyboardEvent>, string[]]>([
    ['⌘＋英字', { key: 'j', code: 'KeyJ', metaKey: true }, ['⌘', 'J']],
    ['⌥＋英字（文字が変わる）', { key: '˚', code: 'KeyK', altKey: true }, ['⌥', 'K']],
    ['⌥＋数字（文字が変わる）', { key: '¡', code: 'Digit1', altKey: true }, ['⌥', '1']],
    ['⌥＋英字（文字が決まらない）', { key: 'Dead', code: 'KeyE', altKey: true }, ['⌥', 'E']],
    [
      '⌥⇧⌘',
      { key: 'J', code: 'KeyJ', altKey: true, shiftKey: true, metaKey: true },
      ['⌥', '⇧', '⌘', 'J'],
    ],
  ])('Mac の%s: 変えたキーがそのまま効く', (_, press, keys) => {
    pretendMac()
    const { changed } = recordOn(ev(press))
    expect(matchesShortcut(ev(press), changed)).toBe(true)
    expect(getShortcutKeys(changed)).toEqual(keys)
  })

  it('⌘ と Ctrl は同じものとして保存し、どちらを押しても効く', () => {
    const withCtrl = ev({ key: 'j', code: 'KeyJ', ctrlKey: true })
    const withCommand = ev({ key: 'j', code: 'KeyJ', metaKey: true })
    expect(shortcutFromEvent(withCtrl)).toEqual({ key: 'j', modifiers: { meta: true } })
    expect(shortcutFromEvent(withCommand)).toEqual({ key: 'j', modifiers: { meta: true } })
    expect(matchesShortcut(withCommand, recordOn(withCtrl).changed)).toBe(true)
  })

  it.each(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Eisu', 'KanaMode', 'Dead', 'Process'])(
    '%s だけでは、キーにしない',
    (key) => expect(shortcutFromEvent(ev({ key }))).toBeNull()
  )

  it('変換中は受け付けない', () => {
    expect(shortcutFromEvent(ev({ key: 'j', code: 'KeyJ', isComposing: true }))).toBeNull()
  })
})

describe('変えたキーの当てはめ', () => {
  const { id } = byAction('setTool:rectangle')
  const find = (shortcuts: typeof DEFAULT_SHORTCUTS, action: string) =>
    shortcuts.find((s) => s.action === action)

  it('以前の形（Ctrl を分けて保存）も、効く形に直して読む', () => {
    const shortcuts = applyCustomKeys([
      { id, customKey: 'j', modifiers: { ctrl: true, shift: true } },
    ])
    expect(find(shortcuts, 'setTool:rectangle')?.modifiers).toEqual({ meta: true, shift: true })
    const press = ev({ key: 'J', code: 'KeyJ', ctrlKey: true, shiftKey: true })
    expect(findShortcutAction(press, shortcuts)).toBe('setTool:rectangle')
  })

  it('はじめと同じキーにしたら、変えていないものとして扱う', () => {
    expect(applyCustomKeys([{ id, customKey: 'r', modifiers: {} }])).toEqual(DEFAULT_SHORTCUTS)
  })

  it('変えられない操作と、無くなった操作の保存値は使わない', () => {
    const copy = byAction('copy')
    const shortcuts = applyCustomKeys([
      { id: copy.id, customKey: 'j', modifiers: {} },
      { id: 'removed', customKey: 'j', modifiers: {} },
    ])
    expect(shortcuts).toEqual(DEFAULT_SHORTCUTS)
  })

  it('一覧に出していない別名のキー（A＝矢印）より、変えたキーを優先する', () => {
    const press = ev({ key: 'a', code: 'KeyA' })
    expect(findShortcutAction(press, DEFAULT_SHORTCUTS)).toBe('setTool:arrow')
    expect(findShortcutAction(press, recordOn(press).shortcuts)).toBe('setTool:rectangle')
  })

  it('変えた後に、同じキーがはじめのキーに加わっても、変えたキーを優先する', () => {
    // ⇧⌘C は、あとから「画像としてコピー」のキーになった
    const panels = byAction('togglePanels')
    const shortcuts = applyCustomKeys([
      { id: panels.id, customKey: 'c', modifiers: { meta: true, shift: true } },
    ])
    const press = ev({ key: 'C', code: 'KeyC', ctrlKey: true, shiftKey: true })
    expect(findShortcutAction(press, DEFAULT_SHORTCUTS)).toBe('copyAsImage')
    expect(findShortcutAction(press, shortcuts)).toBe('togglePanels')
  })

  it.each(['/', '?'])('⇧⌘/ が「%s」として届いても、使い方を開く', (key) => {
    const press = ev({ key, code: 'Slash', ctrlKey: true, shiftKey: true })
    expect(findShortcutAction(press, DEFAULT_SHORTCUTS)).toBe('showShortcuts')
  })

  it('古いキーは効かなくなる', () => {
    const { shortcuts } = recordOn(ev({ key: 'j', code: 'KeyJ' }))
    expect(findShortcutAction(ev({ key: 'r', code: 'KeyR' }), shortcuts)).toBeNull()
  })

  it('使っている操作の名前を返す（自分のキーと、空いているキーは除く）', () => {
    const owner = (press: Partial<KeyboardEvent>) => findKeyOwner(ev(press), DEFAULT_SHORTCUTS, id)
    expect(owner({ key: 'o', code: 'KeyO' })).toBe('丸')
    expect(owner({ key: 'r', code: 'KeyR' })).toBeUndefined()
    expect(owner({ key: 'j', code: 'KeyJ' })).toBeUndefined()
    // Space は、押している間に画面を動かすキー
    expect(owner({ key: ' ', code: 'Space' })).toBe('画面を動かす')
  })

  it('ブラウザが決めているキーと、変更をやめるのに使うキーは変えられない', () => {
    const fixed = DEFAULT_SHORTCUTS.filter((s) => !canChangeKey(s)).map((s) => s.action)
    expect(fixed.filter((action) => !action.startsWith('nudge:'))).toEqual([
      'cut',
      'copy',
      'paste',
      'deselect',
      'selectNext',
      'selectPrevious',
    ])
  })
})

describe('英字の並びが違うキーボード', () => {
  const QWERTY = 'qwertyuiopasdfghjklzxcvbnm'
  const LAYOUTS = {
    Dvorak: `',.pyfgcrlaoeuidhtn;qjkxbm`,
    Colemak: 'qwfpgjluy;arstdhneizxcvbkm',
    AZERTY: 'azertyuiopqsdfghjkwxcvbn,;',
  }
  const press = (key: string, code: string, ctrlKey: boolean) =>
    findShortcutAction(ev({ key, code, ctrlKey }), DEFAULT_SHORTCUTS)

  it.each(Object.entries(LAYOUTS))('%s: 押した文字の操作になる', (_, layout) => {
    ;[...layout].forEach((key, i) => {
      const position = `Key${QWERTY[i].toUpperCase()}`
      // 記号は、その記号に決まった操作が無ければ、何もしない
      const own = /[a-z]/.test(key) ? `Key${key.toUpperCase()}` : ''
      for (const isCtrl of [false, true]) {
        expect([key, press(key, position, isCtrl)]).toEqual([key, press(key, own, isCtrl)])
      }
    })
  })

  it('英字が届かないとき（かな入力など）は、キーの位置で見る', () => {
    expect(press('す', 'KeyR', false)).toBe('setTool:rectangle')
    expect(press('к', 'KeyR', false)).toBe('setTool:rectangle')
    // Mac の ⌥⌘K
    const press2 = ev({ key: '˚', code: 'KeyK', altKey: true, metaKey: true })
    expect(findShortcutAction(press2, DEFAULT_SHORTCUTS)).toBe('createComponent')
  })
})

describe('ほかのツールと同じ、重なり順のキー', () => {
  const find = (press: Partial<KeyboardEvent>) => findShortcutAction(ev(press), DEFAULT_SHORTCUTS)

  it.each<[string, Partial<KeyboardEvent>, string]>([
    ['⌘]', { key: ']', metaKey: true }, 'bringForward'],
    ['⌘[', { key: '[', metaKey: true }, 'sendBackward'],
    ['Ctrl+]', { key: ']', ctrlKey: true }, 'bringForward'],
    ['Ctrl+Alt+]', { key: ']', ctrlKey: true, altKey: true }, 'bringToFront'],
    ['Ctrl+Alt+[', { key: '[', ctrlKey: true, altKey: true }, 'sendToBack'],
    // Mac では、Option を押しながらだと引用符になる
    ['⌥⌘]', { key: '‘', metaKey: true, altKey: true }, 'bringToFront'],
    ['⌥⌘[', { key: '“', metaKey: true, altKey: true }, 'sendToBack'],
    ['} として届く ⌥⌘]', { key: '}', metaKey: true, altKey: true }, 'bringToFront'],
    ['{ として届く ⌥⌘[', { key: '{', metaKey: true, altKey: true }, 'sendToBack'],
    ['⇧]', { key: '}', shiftKey: true }, 'bringToFront'],
    ['⇧[', { key: '{', shiftKey: true }, 'sendToBack'],
    // Shift を押しても文字が変わらないまま届く環境
    ['] として届く ⇧]', { key: ']', shiftKey: true }, 'bringToFront'],
    [']', { key: ']' }, 'bringForward'],
    ['[', { key: '[' }, 'sendBackward'],
  ])('%s', (_, press, action) => expect(find(press)).toBe(action))

  it('一覧には出さない', () => {
    const forward = DEFAULT_SHORTCUTS.filter((s) => s.action === 'bringForward')
    expect(forward.map((s) => getShortcutKeys(s))).toEqual([[']']])
  })

  it('⌥⌘] に変えたキーも、そのまま効いて、刻印どおりに見せる', () => {
    pretendMac()
    const press = ev({ key: '‘', code: 'BracketRight', altKey: true, metaKey: true })
    const { shortcuts, changed } = recordOn(press)
    expect(findShortcutAction(press, shortcuts)).toBe('setTool:rectangle')
    expect(getShortcutKeys(changed)).toEqual(['⌥', '⌘', ']'])
  })
})

describe('キーの重なりと表示', () => {
  it('はじめのキーは、どれも重ならない', () => {
    const texts = DEFAULT_SHORTCUTS.map((s) => getShortcutKeys(s).join('+'))
    expect(new Set(texts).size).toBe(texts.length)
  })

  it('Mac では記号、それ以外では名前で見せる', () => {
    expect(getShortcutKeys(byAction('copyAsImage'))).toEqual(['Ctrl', 'Shift', 'C'])
    pretendMac()
    expect(getShortcutKeys(byAction('copyAsImage'))).toEqual(['⇧', '⌘', 'C'])
  })

  it('記号は、キーの刻印に合わせて見せる', () => {
    expect(getShortcutKeys(byAction('showShortcuts'))).toEqual(['?'])
    expect(getShortcutKeys(byAction('bringToFront'))).toEqual(['Shift', ']'])
    expect(getShortcutKeys(byAction('zoomIn'))).toEqual(['Ctrl', '+'])
  })
})

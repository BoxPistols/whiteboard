import { getModifierKeys, type Modifier } from '../shortcuts'
import { EDITOR_LABELS, HELP_LABELS } from './labels'

// 操作の1手。キーは札で、マウスや指の動きは言葉で見せる
export type GestureStep = { key: Modifier | 'space' } | { move: string }

export interface Gesture {
  // 絵を選ぶのに使う
  id:
    | 'pan'
    | 'zoom'
    | 'menu'
    | 'write'
    | 'keep'
    | 'marquee'
    | 'add'
    | 'deep'
    | 'duplicate'
    | 'straight'
    | 'ratio'
    | 'free'
    | 'unlinked'
    | 'image'
    | 'folder'
  label: string
  // 同じことをするやり方（どれでもよい）。それぞれ、行う順に並べる
  ways: GestureStep[][]
}

const COMMAND: GestureStep = { key: 'meta' }
const SHIFT: GestureStep = { key: 'shift' }
const ALT: GestureStep = { key: 'alt' }
const SPACE: GestureStep = { key: 'space' }
const DRAG: GestureStep = { move: 'ドラッグ' }
const CLICK: GestureStep = { move: 'クリック' }
const SCROLL: GestureStep = { move: 'スクロール' }
const PINCH: GestureStep = { move: 'ピンチ' }

const WRITE = '文字を書く・中へ入る'
const ZOOM = '画面を拡大・縮小'
const MENU = 'メニューを開く'
const MARQUEE = '範囲で選ぶ'
const ADD = '選択に足す・外す'
const MARQUEE_WAYS: GestureStep[][] = [[{ move: '空いた所をドラッグ' }]]
const FOLDER: Gesture = {
  id: 'folder',
  label: 'レイヤーをフォルダにまとめる',
  ways: [[{ move: 'ほかの行に重ねる' }]],
}
// 図形と線は、開いた小窓の「続けて使う」で同じことができるため、ここでは付箋と文字について書く
const KEEP: Gesture = {
  id: 'keep',
  label: EDITOR_LABELS.lockTool,
  ways: [[{ move: 'ツールをもう一度押す' }]],
}

// マウスとトラックパッドでの操作
export const MOUSE_GESTURES: Gesture[] = [
  { id: 'pan', label: HELP_LABELS.pan, ways: [[SCROLL], [SPACE, DRAG]] },
  { id: 'zoom', label: ZOOM, ways: [[PINCH], [COMMAND, SCROLL]] },
  { id: 'write', label: WRITE, ways: [[{ move: 'ダブルクリック' }]] },
  { id: 'menu', label: MENU, ways: [[{ move: '右クリック' }]] },
  KEEP,
  { id: 'marquee', label: MARQUEE, ways: MARQUEE_WAYS },
  { id: 'add', label: ADD, ways: [[SHIFT, CLICK]] },
  { id: 'deep', label: 'グループの中を選ぶ', ways: [[COMMAND, CLICK]] },
  { id: 'duplicate', label: '複製', ways: [[ALT, DRAG]] },
  { id: 'straight', label: 'まっすぐ動かす', ways: [[SHIFT, DRAG]] },
  { id: 'ratio', label: '縦横比を保つ', ways: [[SHIFT, { move: '角をドラッグ' }]] },
  // 先に ⌘ を押すと範囲選択になるため、順番が分かるように書く
  { id: 'free', label: '吸着させない', ways: [[{ move: 'ドラッグ中に' }, COMMAND]] },
  { id: 'unlinked', label: '線を図形につながない', ways: [[COMMAND, { move: '線を引く' }]] },
  { id: 'image', label: '画像を置く', ways: [[{ move: 'ファイルをドロップ' }]] },
  FOLDER,
]

export const TOUCH_GESTURES: Gesture[] = [
  { id: 'pan', label: HELP_LABELS.pan, ways: [[{ move: '2本指でドラッグ' }]] },
  { id: 'zoom', label: ZOOM, ways: [[PINCH]] },
  { id: 'write', label: WRITE, ways: [[{ move: 'ダブルタップ' }]] },
  { id: 'menu', label: MENU, ways: [[{ move: '長押し' }]] },
  { id: 'marquee', label: MARQUEE, ways: MARQUEE_WAYS },
  { id: 'add', label: ADD, ways: [[{ move: '要素を長押し' }]] },
  KEEP,
  FOLDER,
]

// 札に書くキーの名前
export const getGestureKey = (key: Modifier | 'space'): string =>
  key === 'space' ? 'Space' : getModifierKeys({ [key]: true })[0]

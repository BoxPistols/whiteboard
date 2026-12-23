export const COMPONENTS_STORAGE_KEY = 'components'
export const COMPONENT_EDIT_STORAGE_KEY = 'twb-component-edit'
export const COMPONENT_DRAG_TYPE = 'application/x-twb-component'

export const COMPONENT_LABELS = {
  title: '部品',
  defaultName: '部品',
  create: '部品にする',
  createNeedsSelection: '要素を選ぶと使えます',
  createNeedsFinish: '編集を終えると使えます',
  alreadyComponent: 'すでに部品です',
  edit: '編集',
  editLong: '元の部品を編集',
  detach: '切り離す',
  detachLong: '部品から切り離す',
  overrides: 'ここだけ変える',
  reset: '元の部品に合わせる',
  rename: '名前を変える',
  renameOf: 'の名前を変える',
  remove: '削除',
  removeOf: 'を削除',
  place: 'を置く',
  actions: '操作',
  colorOf: 'の色',
  fillOf: 'の塗り',
  strokeOf: 'の線',
  textFillOf: 'の文字の色',
  insertHint: 'クリックで置く・ドラッグで場所を決める',
  search: '部品を探す',
  clearSearch: '検索をやめる',
  empty: '要素を選んで「部品にする」を押すと、ここから何度でも置けます。',
  emptyHint: '部品を編集すると、置いたものすべてに反映されます。',
  noMatch: '見つかりません',
  missing: '元の部品は削除されています',
  // 編集の帯では、長い名前だけを省けるよう、前後の言葉を分けて持つ
  quoteStart: '「',
  quoteEnd: '」',
  variantOf: 'の',
  editing: 'を編集中',
  editingHint: '完了すると、ボードに置いたものすべてに反映されます',
  done: '完了',
  cancel: 'やめる',
  variant: 'バリアント',
  variantName: 'バリアントの名前',
  baseVariant: '標準',
  addVariant: 'バリアントを追加',
} as const

// メニューの文に入れる名前。長いままだと文末の「を削除」などが切れて、項目を見分けられない。
// 幅360の画面で「（名前）の名前を変える」が収まる長さにする
const MAX_MENU_NAME = 13
export const shortenName = (name: string): string => {
  const letters = [...name]
  return letters.length > MAX_MENU_NAME ? `${letters.slice(0, MAX_MENU_NAME - 1).join('')}…` : name
}

// 消す前の確認。使っているときだけ、数と、消した後にどうなるかを添える
export const confirmRemoveComponent = (name: string, usage: number): string =>
  `「${name}」を削除しますか？${
    usage > 0
      ? `ボードで${usage}個使っています。置いたものは見た目を保ったまま残りますが、以後まとめて変えられなくなります。`
      : ''
  }`

export const confirmRemoveVariant = (name: string): string =>
  `「${name}」を削除しますか？使っているものは「${COMPONENT_LABELS.baseVariant}」に戻ります。`

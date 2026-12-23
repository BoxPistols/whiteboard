export const COMPONENTS_STORAGE_KEY = 'components'
export const COMPONENT_EDIT_STORAGE_KEY = 'twb-component-edit'
export const COMPONENT_DRAG_TYPE = 'application/x-twb-component'

export const COMPONENT_LABELS = {
  title: '部品',
  defaultName: '部品',
  create: '部品にする',
  edit: '編集',
  editLong: '元の部品を編集',
  detach: '切り離す',
  detachLong: '部品から切り離す',
  overrides: 'ここだけ変える',
  resetOverrides: '元に戻す',
  rename: '名前を変える',
  remove: '削除',
  removeConfirm:
    'を削除しますか？ボードに置いたものは見た目を保ったまま残りますが、以後まとめて変えられなくなります。',
  place: 'を置く',
  actions: 'の操作',
  colorOf: 'の色',
  insertHint: 'クリックで置く・ドラッグで場所を決める',
  search: '部品を探す',
  empty: '要素を選んで「部品にする」を押すと、ここから何度でも置けます。',
  emptyHint: '部品を編集すると、置いたものすべてに反映されます。',
  noMatch: '見つかりません',
  missing: '元の部品は削除されています',
  editing: 'を編集中',
  editingHint: '完了すると、ボードに置いたものすべてに反映されます',
  done: '完了',
  cancel: 'やめる',
  usage: '個使用中',
  variant: 'バリアント',
  baseVariant: '標準',
  addVariant: 'バリアントを追加',
  removeVariant: 'バリアントを削除',
  renameVariant: 'バリアントの名前を変える',
} as const

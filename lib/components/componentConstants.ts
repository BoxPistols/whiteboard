export const COMPONENTS_STORAGE_KEY = 'components'
export const COMPONENT_EDIT_STORAGE_KEY = 'twb-component-edit'
export const COMPONENT_DRAG_TYPE = 'application/x-twb-component'

export const COMPONENT_LABELS = {
  tab: 'アセット',
  title: 'コンポーネント',
  defaultName: 'コンポーネント',
  create: 'コンポーネントにする',
  createShort: '登録',
  edit: '編集',
  detach: '切り離す',
  detachLong: 'インスタンスを切り離す',
  editLong: '元のコンポーネントを編集',
  resetOverrides: '上書きを戻す',
  overrides: '中身の上書き',
  rename: '名前を変更',
  remove: '削除',
  removeConfirm:
    'をアセットから削除しますか？配置済みのインスタンスは見た目を保ったまま残りますが、以後まとめて更新できなくなります。',
  insertHint: 'クリックで配置 / ドラッグで位置を指定',
  search: '検索',
  empty: '図形を選んで「登録」すると、ここから何度でも配置できます。',
  noMatch: '一致するコンポーネントがありません',
  missing: '元のコンポーネントは削除されています',
  editing: 'を編集中',
  editingHint: '完了すると、すべてのインスタンスに反映されます',
  done: '完了',
  cancel: 'やめる',
  usage: '個使用中',
  variant: 'バリアント',
  baseVariant: '標準',
  addVariant: 'バリアントを追加',
  removeVariant: 'このバリアントを削除',
} as const

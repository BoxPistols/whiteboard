import type { ThemeChoice } from '../slices/pageTheme'
import type { CloudProblem } from '../sync/cloudError'
import type { CloudPlace } from '../sync/cloudTypes'

// アプリの名前と紹介文（検索結果や、アプリとして追加する画面に出る）
export const APP_LABELS = {
  name: 'The White Board',
  shortName: 'White Board',
  description:
    '図形・付箋・矢印をすぐに描ける、日本語のホワイトボード。登録はいりません。描いた内容は、このブラウザの中に保存されます。',
  keywords: [
    'whiteboard',
    'ホワイトボード',
    '図形',
    '付箋',
    '矢印',
    'フレーム',
    'ペン',
    '部品',
    'デザイントークン',
  ],
} as const

// キャンバス編集まわりの i18n 対象文言
export const EDITOR_LABELS = {
  separator: '、',
  board: 'ボード',
  copySuffix: 'のコピー',
  unlock: 'ロックを解除',
  saveAsImage: 'PNG で保存',
  saveAsJpg: 'JPG で保存',
  table: '表',
  connect: '矢印でつなぐ',
  fitToGrid: 'グリッドにそろえる',
  showGrid: 'グリッドを表示',
  addToSelection: '選択に足す',
  removeFromSelection: '選択から外す',
  stopAutoLayout: '自動で並べるのをやめる',
  dissolveFrame: 'フレームを外す',
  boardMenu: 'ボードの操作',
  toolbar: 'ツール',
  shapes: '図形',
  lines: '線・矢印',
  lockTool: '続けて使う',
  selectionBar: '選択中の要素の操作',
  frameName: 'フレームの名前',
} as const

// 選択が変わったときに読み上げる文（「四角 1、3個中2個目」）
export const SELECTION_LABELS = {
  none: '選択なし',
  separator: '、',
  total: '個中',
  position: '個目',
} as const

export const PANEL_LABELS = {
  layers: 'レイヤー',
  assets: '部品',
  tokens: 'トークン',
  leftPanel: 'レイヤー・部品・トークン',
  properties: '詳しい設定',
  multiple: '個を選択中',
  mixed: '混在',
  position: '位置と大きさ',
  length: '長さ',
  width: '幅',
  height: '高さ',
  rotation: '回転',
  cornerRadius: '角丸',
  lockAspect: '縦横比を固定',
  opacity: '不透明度',
  opacityOf: 'の不透明度',
  fill: '塗り',
  stroke: '線',
  text: '文字',
  groupColors: 'グループ内の色',
  close: '閉じる',
  done: '完了',
  resize: 'パネルの幅を変える',
  board: 'ボードの設定',
  background: '背景',
  grid: 'グリッド',
  gridShow: '表示する',
  gridSnap: 'グリッドに合わせて置く',
  gridSize: '間隔',
  gridColor: 'グリッドの色',
  gridOpacity: '濃さ',
  notes: 'メモ',
  notesHint: 'このページのメモ',
  behavior: '操作',
  nudge: 'Shift+矢印キーで動く幅',
  autoTextColor: '背景に合わせて文字の色を変える',
} as const

// レイヤーの一覧
export const LAYER_LABELS = {
  empty: 'レイヤーがありません',
  emptyHint: 'ボードに置いたものが、ここに並びます',
  name: 'レイヤーの名前',
  open: '中を開く',
  close: '中を閉じる',
  show: '表示する',
  hide: '隠す',
  lock: 'ロック',
  unlock: 'ロックを解除',
  menu: 'レイヤーの操作',
  // 動かしている間の案内
  items: '個のレイヤー',
  mergeHint: '新しいフォルダにまとめる',
  enterHint: 'に入れる',
  leaveHint: '外に出す',
} as const

// レイヤーの右クリックメニュー
export const LAYER_MENU_LABELS = {
  rename: '名前を変える',
  group: 'フォルダにまとめる',
  dissolve: 'フォルダをほどく',
  forward: '前面へ',
  backward: '背面へ',
  show: '表示する',
  hide: '隠す',
  lock: 'ロック',
  unlock: 'ロックを解除',
  duplicate: '複製',
  remove: '削除',
  createFolder: '空のフォルダを作る',
} as const

// 色・線・文字など、見た目の設定
export const STYLE_LABELS = {
  color: '色',
  fill: '塗りの色',
  stroke: '線の色',
  textFill: '文字の色',
  lineStyle: '線の太さと種類',
  lineWidth: '線の太さ',
  solid: '実線',
  dashed: '破線',
  lineShape: '線の形',
  straight: 'まっすぐ',
  elbow: 'かぎ形',
  heads: '矢じり',
  headNone: '矢じりなし',
  headEnd: '片側だけ',
  headBoth: '両側',
  write: '文字を書く',
  textSize: '文字の大きさ',
  bold: '太字',
  textAlign: '文字の位置',
  alignLeft: '左に寄せる',
  alignCenter: '中央に寄せる',
  alignRight: '右に寄せる',
  alignTop: '上に寄せる',
  alignMiddle: '上下の中央に寄せる',
  alignBottom: '下に寄せる',
  mosaic: 'モザイク',
  mosaicSize: 'モザイクの粗さ',
  mosaicFine: '細かい',
  mosaicMedium: 'ふつう',
  mosaicCoarse: '粗い',
  // 元の内容はボードに残るため、渡し方を伝える
  mosaicHint: '隠した内容はボードに残っています。人に渡すときは、JPG か PNG にしてください。',
  arrange: '整列',
  layout: '並べ方',
  layoutNone: '自由に置く',
  layoutRow: '横に並べる',
  layoutColumn: '縦に並べる',
  layoutGap: '間隔',
  layoutPadding: '余白',
  layoutAlign: 'そろえ方',
  more: 'その他の操作',
} as const

// 選んだ要素を1枚の画像にする画面
export const IMAGE_LABELS = {
  title: '1枚の画像にする',
  open: '画像の形を選ぶ…',
  shape: '画像の形',
  plain: 'そのまま',
  rounded: '角丸',
  roundedSuffix: '（角丸）',
  preview: 'できあがりの画像',
  copy: 'コピー',
  jpgHint:
    'JPG には、まわりの余白が付きません。透明にもできないため、角の外側はボードの背景の色になります。',
} as const

// 選んだ要素をそろえるボタン
export const ALIGN_LABELS = {
  left: '左をそろえる',
  center: '左右の中央をそろえる',
  right: '右をそろえる',
  distributeH: '横に等間隔で並べる',
  top: '上をそろえる',
  middle: '上下の中央をそろえる',
  bottom: '下をそろえる',
  distributeV: '縦に等間隔で並べる',
} as const

// よく使う文字の大きさ
export const TEXT_SIZE_LABELS = { small: '小', medium: '中', large: '大', huge: '特大' } as const

// 文の中で、利用者が付けた名前を囲む
export const quote = (name: string): string => `「${name}」`

export const COLOR_LABELS = {
  transparent: '透明',
  hex: '色の番号（HEX）',
  custom: '好きな色を作る',
  eyedropper: '画面から色を取る',
  recent: '最近使った色',
  registered: '登録した色',
  tokens: 'トークン',
} as const

export const FILE_LABELS = {
  menu: 'メニュー',
  addImage: '画像を追加',
  exportJson: '全ページを JSON で書き出す',
  exportSvg: 'SVG で書き出す',
  exportPng: 'PNG で書き出す',
  exportJpg: 'JPG で書き出す',
  importJson: 'JSON を読み込む',
  autoSave: '自動で保存しています（このブラウザの中）',
  autoSync: '自動で保存し、ほかの端末と同期しています',
  reset: 'すべてのページを消去',
  resetConfirm:
    'すべてのページの内容を消去しますか？この操作は取り消せません。（部品とトークンは残ります）',
  resetSyncedConfirm:
    'このブラウザにある、すべてのページの内容を消去しますか？この操作は取り消せません。（部品とトークンは残ります）\n\nほかの端末との同期もやめます。これまでに同期した内容と、ほかの端末の内容は消えません。',
} as const

// 画面の明暗。どれか1つを選ぶ
export const THEME_LABELS: Record<ThemeChoice, string> = {
  system: '明暗を端末に合わせる',
  light: 'ライトモード',
  dark: 'ダークモード',
}

export const PAGE_LABELS = {
  switcher: 'ページを切り替える',
  defaultName: 'ページ',
  add: 'ページを追加',
  rename: 'ページの名前を変える',
  remove: 'ページを削除',
  removeConfirm: 'を削除しますか？この操作は取り消せません。',
} as const

export const ZOOM_LABELS = {
  menu: '表示の大きさ',
  percent: '倍率',
  back: '描いたところへ戻る',
} as const

// 使い方とキー操作の画面
export const HELP_LABELS = {
  open: '使い方とキー操作',
  mouse: 'マウスでの操作',
  touch: '指での操作',
  keys: 'キー',
  keysHint: 'キーの表示をクリックすると、別のキーに変えられます',
  changeKey: 'のキーを変える',
  waiting: 'キーを押す…',
  inUse: 'で使用中',
  resetKeys: 'はじめのキーに戻す',
  pan: '画面を動かす',
  place: '画面の中央に置く',
  nudge: '動かす',
  nudgeBig: '大きく動かす',
} as const

// 何も置いていないボードに出す案内
export const GUIDE_LABELS = {
  title: '最初の1つを置く',
  write: 'ダブルクリックで文字',
  writeTouch: 'ダブルタップで文字',
  pan: 'ドラッグで移動',
  panTouch: '2本指で移動・拡大',
} as const

// 数秒で消える、操作の結果の知らせ
export const NOTICE_LABELS = {
  hidden: '隠しました',
  show: '戻す',
  locked: 'ロックしました',
  unlock: '解除',
  saved: '保存しました。この内容は、このブラウザの中にあります',
  savedAndSyncing: '保存しました。OneDrive とも同期します',
  notSavedYet: 'ページを開き終えていないため、まだ保存できません',
  exportFailed: '書き出せませんでした',
  nothingToExport: '書き出すものがありません',
  copied: 'コピーしました',
  copyFailed: 'コピーできませんでした',
  imageCopied: '画像をコピーしました',
  imageSaved: '画像を保存しました',
  imageLoading: '画像を読み込んでいます',
  imagePageChanged: 'ページを切り替えたため、画像を追加しませんでした',
  tooLargeToPaste: '大きすぎるため、別のタブには貼り付けられません',
  importWhileEditing: '部品の編集を終えてから読み込んでください',
  pasteEmpty: '貼り付けられる文字がありません',
  tokensKept: 'トークンの値は、いまのボードのままです',
  pasteFailed: 'クリップボードを読み取れませんでした。ブラウザの許可を確かめてください',
} as const

// 保存・読み込みの失敗の種類（lib/storage.ts の SaveError）ごとの知らせ。
// mark は、説明を閉じた後も、直るまで残しておく印
export const SAVE_LABELS = {
  full: {
    mark: '保存できていません',
    title: '保存できませんでした',
    hint: 'ブラウザの保存容量がいっぱいです。使わないページや画像を消すと、また保存できます。',
  },
  blocked: {
    mark: '保存できていません',
    title: '保存できませんでした',
    hint: 'メニューの「全ページを JSON で書き出す」で、作業内容を手元に残してください。',
  },
  unreadable: {
    mark: '前の内容を読み込めていません',
    title: '前の内容を読み込めませんでした',
    hint: 'この画面を開き直してください。いま描いたものも、別のページとして残ります。',
  },
} as const

// ほかの端末との同期
export const CLOUD_LABELS = {
  title: 'ほかの端末と同期',
  stop: '同期をやめる',
  syncedAt: '最後の同期',
  syncNow: '今すぐ同期',
  syncing: '同期しています',
  automatic: '変更は自動で同期します。',
  notSyncedYet: 'まだ同期していません',
  showDetail: '詳しく',
  copied: 'ほかの端末でも変えていたページがあったため、この端末で描いた分を別のページに分けました',
  // フォルダを選べず、サインインも使えないブラウザ
  unavailable: 'このブラウザでは、同期を使えません。パソコンの Chrome か Edge で開いてください。',
  unavailableHint: (exportName: string, importName: string) =>
    `内容を移すだけなら、移す元の端末のメニューで「${exportName}」を、移す先の端末で「${importName}」を使えます。`,
} as const

// つなぐ先（lib/sync/cloudTypes.ts の CloudPlace）ごとの言葉
export const CLOUD_PLACE_LABELS = {
  firebase: {
    name: 'Google でサインイン',
    intro:
      'ページ・部品・トークンを、サーバー（Google の Firebase）に保存します。iPhone・iPad・パソコンのどれでも、同じ Google アカウントでサインインすると、続きから描けます。',
    privacy: '使えるのは、このアプリの管理者が許可したアカウントだけです。',
    note: '',
    session:
      'サインインは、開き直しても続きます。iPhone と iPad の Safari では、しばらく使わないと、サインインし直すことがあります。',
    connect: 'Google でサインイン',
    reconnect: 'アカウントを選び直す',
    renew: 'サインインし直す',
    connecting: 'サインインしています',
    account: 'アカウント',
    connected: 'サーバーとつながりました。変更は自動で同期します',
    stopHint: '同期をやめても、このブラウザとサーバーの内容は、どちらも残ります。',
  },
  folder: {
    name: 'フォルダを選ぶ',
    intro:
      'OneDrive や iCloud Drive などで同期しているフォルダを選ぶと、ページ・部品・トークンをその中に保存します。ほかのパソコンでも同じフォルダを選ぶと、続きから描けます（iPad と iPhone では使えません）。',
    privacy: '読み書きするのは、選んだフォルダの中に作る「The White Board」フォルダだけです。',
    note: 'iCloud Drive は、一番上のフォルダを選べません。中にフォルダを作り、それを選んでください。',
    session:
      '次に開いたとき、フォルダを使ってよいか、ブラウザが確かめることがあります。「サイトアクセス時は常に許可」を選ぶと、その後は確かめません。',
    connect: 'フォルダを選ぶ',
    reconnect: 'フォルダを選び直す',
    renew: '許可する',
    connecting: '確かめています',
    account: 'フォルダ',
    connected: 'フォルダとつながりました。変更は自動で同期します',
    stopHint: '同期をやめても、このブラウザとフォルダの内容は、どちらも残ります。',
  },
  oneDrive: {
    name: 'OneDrive にサインイン',
    intro:
      'ページ・部品・トークンを、自分の OneDrive に保存します。ほかの端末でも同じアカウントでサインインすると、続きから描けます。',
    privacy:
      '読み書きするのは、OneDrive の中に作る、このアプリ専用のフォルダだけです。内容を見られるのは、そのアカウントを使う人だけです。',
    note: '',
    session:
      '安全のため、ブラウザを閉じた後や、約24時間ごとに、サインインし直す必要があります。その間に描いたものも、サインインし直すと同期します。',
    connect: 'Microsoft アカウントでサインイン',
    reconnect: 'サインインし直す',
    renew: 'サインインし直す',
    connecting: 'サインインしています',
    account: 'アカウント',
    connected: 'OneDrive とつながりました。変更は自動で同期します',
    stopHint: '同期をやめても、このブラウザと OneDrive の内容は、どちらも残ります。',
  },
} as const satisfies Record<CloudPlace, Record<string, string>>

interface ProblemLabel {
  title: string
  hint: string
}

const SHARED_PROBLEM_LABELS = {
  offline: {
    title: 'オフラインです',
    hint: '描いたものはこのブラウザに保存しています。つながったら同期します。',
  },
  newer: {
    title: '新しい版で保存された内容です',
    hint: 'この画面を開き直すと、また同期します。',
  },
  gone: {
    title: 'フォルダが見つかりません',
    hint: 'OneDrive などのアプリが動いているか確かめてください。フォルダを移したり、名前を変えたりしたときは、選び直してください。',
  },
  blocked: {
    title: 'サインインの窓を開けませんでした',
    hint: 'もう一度押してください。開かないときは、ブラウザの設定で、このサイトのポップアップを許可してください。',
  },
  unsaved: {
    title: 'このブラウザに保存できていません',
    hint: '保存できるようになったら、同期を続けます。',
  },
  failed: {
    title: '同期できませんでした',
    hint: '描いたものはこのブラウザに保存しています。しばらくして、もう一度試します。',
  },
} as const

// 同期できない理由（lib/sync/cloudError.ts）ごとの知らせ
export const CLOUD_PROBLEM_LABELS: Record<CloudPlace, Record<CloudProblem, ProblemLabel>> = {
  firebase: {
    ...SHARED_PROBLEM_LABELS,
    expired: {
      title: 'サインインし直してください',
      hint: '描いたものはこのブラウザに保存しています。サインインし直すと、続きから同期します。',
    },
    full: {
      title: 'サーバーで使える量を超えました',
      hint: '描いたものはこのブラウザに保存しています。1日の上限なら、翌日にまた同期します。続くときは、写真の多いページを減らしてください。',
    },
    denied: {
      title: 'このアカウントでは使えません',
      hint: '許可された Google アカウントを選び直してください。',
    },
    gone: {
      title: 'サーバーの準備が済んでいません',
      hint: 'Firebase の設定が足りません。このアプリの管理者は、手順書（docs/firebase-sync.md）を確かめてください。',
    },
    partial: {
      title: '一部を読み込めませんでした',
      hint: 'サーバーから読み込めないページか部品があります。ほかの内容は同期できています。',
    },
  },
  folder: {
    ...SHARED_PROBLEM_LABELS,
    expired: {
      title: 'フォルダを使う許可が要ります',
      hint: '描いたものはこのブラウザに保存しています。許可すると、続きから同期します。ブラウザが確かめてこないときは、同期をやめて、フォルダを選び直してください。',
    },
    full: {
      title: '保存先の空きが足りません',
      hint: '要らないファイルを消すと、また同期します。',
    },
    denied: {
      title: 'フォルダを使えませんでした',
      hint: 'もう一度フォルダを選び、編集を許可してください。',
    },
    partial: {
      title: 'まだ届いていないファイルがあります',
      hint: '届いたら、続きを取り込みます。長く待っても変わらないときは、ほかのパソコンでこの画面を開いてください。',
    },
  },
  oneDrive: {
    ...SHARED_PROBLEM_LABELS,
    expired: {
      title: 'サインインの期限切れ',
      hint: '描いたものはこのブラウザに保存しています。サインインし直すと、続きから同期します。',
    },
    full: {
      title: 'OneDrive の空きが足りません',
      hint: 'OneDrive の要らないファイルを消すと、また同期します。',
    },
    denied: {
      title: 'OneDrive を使う許可がありません',
      hint: 'サインインし直して、アプリの利用を許可してください。職場や学校のアカウントでは、管理者の許可が要ることがあります。',
    },
    partial: {
      title: '一部を読み込めませんでした',
      hint: 'OneDrive から読み込めないページか部品があります。ほかの内容は同期できています。',
    },
  },
}

export const LOAD_LABELS = {
  brokenObjects: {
    title: '読み込めない要素がありました',
    hint: '壊れていた要素だけを除いて開きました。',
  },
  brokenPage: {
    title: 'ページを開けませんでした',
    hint: '内容が壊れています。元のデータは消さずに残しています。',
  },
  unsupportedFile: {
    title: 'ファイルを読み込めませんでした',
    hint: '読み込めるのは、画像と、「全ページを JSON で書き出す」で作ったファイルです。',
  },
} as const

// 画面の表示で例外が起きたとき
export const CRASH_LABELS = {
  title: '画面を表示できませんでした',
  kept: '描いた内容は、このブラウザに残っています',
  partlyKept: '最後に保存できた所までの内容が、このブラウザに残っています',
  reopen: '開き直す',
} as const

export const SCALE_LABEL = '線や文字も一緒に拡大縮小'
export const SCALE_HINT = 'オンの間は、大きさを変えると、線の太さや文字も同じ比率で変わります'

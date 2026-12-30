import type { TokensData } from '../tokens/tokenTypes'

// クラウドに置くファイルの形。
// 1ページ・1部品・1枚の写真を、それぞれ書き換えないファイルとして置き、いま使うものを一覧（CloudBoard）で指す。
// 途中で通信が切れても、一覧を書き換えるまでは、ほかの端末から見える内容は変わらない

// 一覧から指す、1つの内容
export interface CloudFile {
  file: string
  // 中から抜き出した写真のファイル
  images: string[]
}

interface CloudEntry extends CloudFile {
  id: string
  name: string
  // 中身の版。中身を変えるたびに変わる
  rev: string
}

export interface CloudPage extends CloudEntry {
  notes?: string
  // これより前の版（新しい順）。端末の中身が、変えたものなのか、古いだけなのかを見分ける
  past: string[]
  // 何も描いていないページ。もう片方に描いてあれば、残さなくてよい
  isEmpty?: true
}

export interface CloudComponent extends CloudEntry {
  // 部品の版の番号。大きい方が新しい
  version: number
}

// ボードの内容。ページと部品は、画面に並ぶ順
export interface BoardContent {
  pages: CloudPage[]
  components: CloudComponent[]
  tokens: TokensData
}

// どの端末も、同じ1つのファイルを書き換える一覧（Firebase と OneDrive）
export interface CloudBoard extends BoardContent {
  format: number
  // 一覧の版
  rev: string
  // 書き換えた回数と、これより前の版（新しい順）。自分の送った分が消されていないかを確かめる
  seq: number
  lineage: string[]
}

export interface CloudItem {
  name: string
  // 内容が変わるたびに変わる印
  tag: string
  modifiedAt: number
}

export interface OpenedItem {
  tag: string
  readText: () => Promise<string>
}

// クラウドの中の、このアプリ専用のフォルダ。できなかったときは CloudError を投げる
export interface CloudFolder {
  // 初めて使うときに、フォルダを用意する
  prepare: () => Promise<void>
  // 無ければ null
  open: (name: string) => Promise<OpenedItem | null>
  // tag を渡すと、その内容から変わっていないときだけ書く。null は、まだ無いときだけ書く。
  // 書いた後の tag を返す。beforeSend は、送る直前に呼ぶ。送らないときは、ここで例外を投げる
  write: (
    name: string,
    text: string,
    tag?: string | null,
    beforeSend?: () => void
  ) => Promise<string>
  list: () => Promise<CloudItem[]>
  // tag の内容から変わっていないときだけ消す
  remove: (name: string, tag: string) => Promise<void>
}

// つなぐ先。Google にサインインして使う自分の Firebase、Microsoft にサインインして使う OneDrive、
// パソコンのフォルダ
export type CloudPlace = 'firebase' | 'oneDrive' | 'folder'

export interface CloudAccount {
  place: CloudPlace
  id: string
  // 画面に出す名前。メールアドレスか、フォルダの名前
  name: string
}

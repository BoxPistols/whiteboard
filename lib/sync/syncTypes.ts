import type { BoardContent } from './cloudTypes'
import type { LocalBoard } from './mergeBoard'

// 手元のボード
export interface BoardAccess {
  // いまの内容。操作の途中などで、入れ替えられないときは null
  read: () => LocalBoard | null
  // 内容を入れ替え、保存し終えるまで待つ。間に入った変更を消さないよう、read に続けて、待たずに呼ぶ。
  // copies は、別のページに分けたページの、元の ID から新しい ID を引く表
  replace: (next: LocalBoard, copies: ReadonlyMap<string, string>) => Promise<void>
}

// 前にそろえたときの一覧（base）と、手元で消したものの覚え書き
export interface SyncMemory<B extends BoardContent> {
  readBase: () => Promise<B | null>
  // 手元の内容が保存されるのを待ってから書く。先に書くと、手元の保存に失敗したとき、
  // 古い内容を、そろえた後に変えたものと取り違える
  writeBase: (base: B) => Promise<void>
  readRemovedIds: () => ReadonlySet<string>
  forgetRemovedIds: (ids: ReadonlySet<string>) => void
}

// 開いた一覧
export interface OpenedBoard<B extends BoardContent> {
  board: B
  // 読めない一覧があって、足りない分があるか
  isPartial?: boolean
  // 手元の変更を、先に載せてあるはずの一覧か（openOwn）。まだ載せていない変更と重なったら、
  // 載せる所からやり直す
  isAfterOwn?: boolean
  // 前にそろえたときの一覧。いまの一覧が、その続きでなければ null
  base: B | null
  // 置くファイルの名前に入れる、この端末の印
  fileMark?: string
  // 開いた後に、ほかの端末が書き換えていないか
  isCurrent: () => Promise<boolean>
  // 合わせた内容にする。変わっていなければ書かない。beforeSend は、送る直前に呼ぶ
  write: (content: BoardContent, beforeSend: () => void) => Promise<B>
  // 要らなくなったファイルの片付けなど。write の後に呼ぶ
  cleanUp: (local: LocalBoard) => Promise<void>
}

// 一覧の置き方。どちらも、中身のファイルをすべて置いてから、一覧を書く
export interface BoardList<B extends BoardContent> {
  // known は、前にそろえたときの一覧
  open: (known: B | null) => Promise<OpenedBoard<B>>
  // この端末が書いた分だけの一覧。ほかの端末の分と混ぜる前に、手元の変更を先に載せる。まだ無ければ null
  openOwn?: (known: B | null) => Promise<OpenedBoard<B> | null>
}

import type { CloudBoard } from './cloudTypes'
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
export interface SyncMemory {
  readBase: () => Promise<CloudBoard | null>
  // 手元の内容が保存されるのを待ってから書く。先に書くと、手元の保存に失敗したとき、
  // 古い内容を、そろえた後に変えたものと取り違える
  writeBase: (base: CloudBoard) => Promise<void>
  readRemovedIds: () => ReadonlySet<string>
  forgetRemovedIds: (ids: ReadonlySet<string>) => void
}

export interface RemoteBoard {
  board: CloudBoard
  // まだ無ければ null
  tag: string | null
}

import type { fabric } from 'fabric'
import type { LongPress } from '../canvas/longPress'
import type { CanvasStore } from '../store'
import type { Point2D } from '../geometry/linear'

// ボードのメニューを開いた所
export interface MenuOrigin {
  // 開いた位置（ボードの座標）。貼り付け先になる
  at?: Point2D | null
  // 指の長押しで開いたとき
  press?: LongPress | null
}

export interface CommandContext extends MenuOrigin {
  canvas: fabric.Canvas
  state: CanvasStore
  // 選択中の要素（文字の入力中は、その文字を持つ要素）
  active: fabric.Object | null
}

export interface Command {
  run: (context: CommandContext) => void
  // 使えない場面では、メニューに出さず、キーも効かせない
  isEnabled?: (context: CommandContext) => boolean
  // 書きかけの文字や、直前の変更を確定せずに実行する。
  // 内容を変えない操作と、続けて行った分を1回で取り消せるようにする操作に付ける
  isContinuous?: boolean
}

export type CommandTable = Record<string, Command>

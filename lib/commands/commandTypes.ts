import type { fabric } from 'fabric'
import type { CanvasStore } from '../store'
import type { Point2D } from '../geometry/linear'

export interface CommandContext {
  canvas: fabric.Canvas
  state: CanvasStore
  // 選択中の要素（文字の入力中は、その文字を持つ要素）
  active: fabric.Object | null
  // 右クリックした場所など、操作の対象となる位置（ボードの座標）
  at?: Point2D | null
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

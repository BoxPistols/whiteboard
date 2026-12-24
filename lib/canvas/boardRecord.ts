import type { fabric } from 'fabric'
import type { SerializedObject } from '../editor/objectGraph'
import { attachImages, detachImages } from './imageRefs'
import { serializeCanvas, type SerializedCanvas } from './serialize'

// 取り消しで戻すための、ある時点のボードの控え。要素ごとの文字列に分けて持ち、
// 前の控えから変わっていない要素は同じ文字列を指す。要素の多いボードでも、
// 1つ直すたびに増えるのは、直した要素の分だけになる
export interface BoardRecord {
  objects: string[]
  // 要素のほかの設定（背景など）
  settings: string
  // 使っている画像の控えの名前
  imageKeys: string[]
  // 全体の大きさと、そのうち前の控えと使い回していない分
  size: number
  addedSize: number
}

export const recordBoard = (canvas: fabric.Canvas, previous?: BoardRecord): BoardRecord => {
  const { json, imageKeys } = detachImages(serializeCanvas(canvas))
  const { objects: nodes, ...rest } = json
  const settings = JSON.stringify(rest)
  const known = new Map(previous?.objects.map((text) => [text, text]))
  let size = settings.length
  let addedSize = settings.length
  const objects = nodes.map((node) => {
    const text = JSON.stringify(node)
    const shared = known.get(text)
    size += text.length
    if (shared === undefined) addedSize += text.length
    return shared ?? text
  })
  return { objects, settings, imageKeys, size, addedSize }
}

export const readBoard = ({ objects, settings }: BoardRecord): SerializedCanvas =>
  attachImages({
    ...(JSON.parse(settings) as Record<string, unknown>),
    objects: objects.map((text) => JSON.parse(text) as SerializedObject),
  })

export const isSameBoard = (a: BoardRecord, b: BoardRecord): boolean =>
  a.settings === b.settings &&
  a.objects.length === b.objects.length &&
  a.objects.every((text, i) => text === b.objects[i])

// 続けて取った控えの、使い回している分を二重に数えない大きさ
export const sizeOfRecords = (records: BoardRecord[]): number =>
  records.reduce((sum, record, i) => sum + (i === 0 ? record.size : record.addedSize), 0)

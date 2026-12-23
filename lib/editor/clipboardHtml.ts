import type { ClipboardData, SerializedObject } from './objectGraph'
import { isPoint, isRecord } from './rawValue'
import { isLayer, isSafeObject } from './safeObject'

// システムのクリップボードには、本文のほかに目印つきの HTML を書く。
// 別のタブへも貼り付けられ、最後にコピーしたものがこのアプリの要素かどうかも見分けられる
const CLIP_ATTRIBUTE = 'data-twb-clip'
// これより大きいデータ（画像など）は目印だけを書く。同じタブの中では、控えから貼り付けられる
const MAX_PAYLOAD_LENGTH = 4_000_000
const MAX_OBJECTS = 5000

const OBJECT_TYPES = new Set([
  'rect',
  'ellipse',
  'circle',
  'polygon',
  'triangle',
  'path',
  'line',
  'i-text',
  'text',
  'textbox',
  'group',
  'image',
])

const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const textOf = (node: SerializedObject): string[] => {
  if (node.visible === false) return []
  const own = typeof node.text === 'string' ? node.text : node.data?.label?.text
  return [...(own ? [own] : []), ...(node.objects ?? []).flatMap(textOf)]
}

export const toClipboardText = ({ objects }: ClipboardData): string =>
  objects.flatMap(textOf).join('\n')

export const toClipboardHtml = (data: ClipboardData): string => {
  const full = JSON.stringify(data)
  const payload = full.length <= MAX_PAYLOAD_LENGTH ? full : JSON.stringify({ id: data.id })
  const text = escapeHtml(toClipboardText(data)).replace(/\n/g, '<br>')
  return `<div ${CLIP_ATTRIBUTE}="${escapeHtml(payload)}">${text}</div>`
}

// 貼り付けでは、知っている種類の要素だけを受け付ける
const isKnownObject = ({ type, objects = [] }: SerializedObject): boolean =>
  OBJECT_TYPES.has(type) &&
  (type === 'group' ? Array.isArray(objects) && objects.every(isKnownObject) : true)

const isClipboardData = (value: unknown): value is ClipboardData => {
  if (!isRecord(value) || typeof value.id !== 'string' || !isPoint(value.center)) return false
  const { objects, layers } = value
  if (!Array.isArray(objects) || objects.length === 0 || objects.length > MAX_OBJECTS) return false
  if (!objects.every((o) => isSafeObject(o) && isKnownObject(o))) return false
  if (!Array.isArray(layers) || !layers.every(isLayer)) return false
  const known = new Set(layers.map((l) => l.objectId))
  return objects.every((o) => typeof o.data?.id === 'string' && known.has(o.data.id))
}

export interface ClipboardMark {
  id: string
  // 中身がそのまま読めるときだけ入る
  data?: ClipboardData
}

// このアプリでコピーした要素かどうかを調べる。そうでなければ null
export const readClipboardHtml = (html: string): ClipboardMark | null => {
  if (!html.includes(CLIP_ATTRIBUTE)) return null
  const element = new DOMParser()
    .parseFromString(html, 'text/html')
    .querySelector(`[${CLIP_ATTRIBUTE}]`)
  try {
    const value: unknown = JSON.parse(element?.getAttribute(CLIP_ATTRIBUTE) ?? '')
    if (!isRecord(value) || typeof value.id !== 'string') return null
    return { id: value.id, ...(isClipboardData(value) && { data: value }) }
  } catch {
    return null
  }
}

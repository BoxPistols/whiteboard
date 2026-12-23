import type { fabric } from 'fabric'

const TEXT_TYPES = new Set(['i-text', 'text', 'textbox'])

// 文字だけの要素か（図形の中の文字は含めない）
export const isTextNode = (node: { type?: string } | null | undefined): boolean =>
  TEXT_TYPES.has(node?.type ?? '')

export const isTextObject = (obj: fabric.Object | null | undefined): obj is fabric.IText =>
  isTextNode(obj)

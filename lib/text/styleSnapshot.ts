import type { fabric } from 'fabric'
import { getNodeKey } from '../components/nodePaths'
import { getBoardTone } from '../editor/boardTone'
import { createLabel, fitLabel, markDirty } from '../label/shapeLabel'
import { useCanvasStore } from '../store'
import { getTextSession } from './inlineEditor'
import { fitTextWidth } from './textObject'
import { readTextStyle } from './textStyle'
import { isTextObject } from './textTypes'

// 書いている文字の書式の控え。文は含めない
export interface StyleSnapshot {
  // 同じ書式なら、同じ値になる
  key: string
  restore: () => void
}

const captureText = (text: fabric.IText): StyleSnapshot => {
  const { fontSize, fontWeight, textAlign, scaleX, scaleY, fill } = text
  // 色は、トークンに従うかどうかなど、決め方も一緒に戻す
  const { baseFill, fillTone, baseTheme, tokenRefs } = text.data ?? {}
  const tone = getBoardTone(useCanvasStore.getState())
  const shape = { fontSize, fontWeight, textAlign, scaleX, scaleY }
  const color = { baseFill, fillTone, baseTheme, tokenRefs }
  return {
    key: JSON.stringify([shape, fill, color]),
    restore: () => {
      // ボードの明るさが変わった後は、前の色に戻すと読めなくなることがある
      const isSameTone = getBoardTone(useCanvasStore.getState()) === tone
      text.set({ ...shape, ...(isSameTone && { fill }) })
      if (isSameTone) text.data = { ...text.data, ...color }
      fitTextWidth(text)
    },
  }
}

const captureLabel = (node: fabric.Object): StyleSnapshot => {
  const { text: _text, ...style } = createLabel(node)
  const tokenRefs = node.data?.tokenRefs
  const tone = getBoardTone(useCanvasStore.getState())
  return {
    key: JSON.stringify([style, tokenRefs]),
    restore: () => {
      const { text, fill, baseFill, baseTheme } = createLabel(node)
      const label = { ...style, text }
      node.data =
        getBoardTone(useCanvasStore.getState()) === tone
          ? { ...node.data, label, tokenRefs }
          : { ...node.data, label: { ...label, fill, baseFill, baseTheme } }
      fitLabel(node)
    },
  }
}

// 書いている文字の、いまの書式を控える
export const captureStyle = (canvas: fabric.Canvas, editor: fabric.IText): StyleSnapshot => {
  const { node, owner } = getTextSession(canvas) ?? { node: editor, owner: editor }
  // 部品の中の文字は、置いた先での変更として戻す
  const nodeKey = node === owner ? null : getNodeKey(owner, node)
  if (nodeKey) {
    const bold = !!readTextStyle(node)?.bold
    const isOverridden = owner.data?.overrides?.[nodeKey]?.bold !== undefined
    return {
      key: String(bold),
      restore: () => {
        const { setInstanceOverride } = useCanvasStore.getState()
        setInstanceOverride(nodeKey, { bold }, owner.data?.id)
        // 元の部品のままだった太さは、変更として残さない（後で部品を太字にしたとき、ここにも届くように）
        if (!isOverridden) setInstanceOverride(nodeKey, { bold: undefined }, owner.data?.id)
      },
    }
  }
  const { key, restore } = isTextObject(node) ? captureText(node) : captureLabel(node)
  return {
    key,
    restore: () => {
      restore()
      node.setCoords()
      markDirty(node)
      canvas.requestRenderAll()
      canvas.fire('object:modified', { target: owner })
    },
  }
}

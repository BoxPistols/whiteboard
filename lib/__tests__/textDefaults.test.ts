import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fabric } from 'fabric'
import { useCanvasStore } from '@/lib/store'
import { createTextAt } from '@/lib/text/createText'
import { setLabel } from '@/lib/label/shapeLabel'
import { setupCanvasContext } from '@/tests/canvasContext'

const STORAGE_KEY = 'twb-style-defaults'

const store = () => useCanvasStore.getState()
const initial = store().styleDefaults

let canvas: fabric.Canvas

const placeText = () => {
  const text = createTextAt({ x: 0, y: 0 }, { text: '見出し' })
  store().insertObjects([text])
  return text
}

setupCanvasContext()
beforeEach(() => {
  localStorage.removeItem(STORAGE_KEY)
  canvas = new fabric.Canvas(document.createElement('canvas'))
  canvas.requestRenderAll = () => canvas
  useCanvasStore.setState({
    fabricCanvas: canvas,
    layers: [],
    history: [],
    historyIndex: -1,
    styleDefaults: initial,
  })
})
afterEach(() => {
  localStorage.removeItem(STORAGE_KEY)
  useCanvasStore.setState({ fabricCanvas: null, styleDefaults: initial })
})

describe('次に書く文字への引き継ぎ', () => {
  it('大きさと太字を、どちらも引き継ぐ', () => {
    placeText()
    store().updateObjectProperty('fontSize', 56)
    store().updateObjectProperty('bold', true)
    expect(placeText()).toMatchObject({ fontSize: 56, fontWeight: 'bold' })
  })

  it('太字をやめたら、次の文字も太字にしない', () => {
    placeText()
    store().updateObjectProperty('bold', true)
    store().updateObjectProperty('bold', false)
    expect(placeText().fontWeight).toBe('normal')
  })

  it('図形の中の文字を太字にしても、文字だけの要素には引き継がない', () => {
    const rect = new fabric.Rect({ width: 200, height: 100, data: { id: 'a' } })
    setLabel(rect, { text: '図形' })
    store().insertObjects([rect])
    store().updateObjectProperty('bold', true)
    expect(rect.data?.label?.bold).toBe(true)
    expect(placeText().fontWeight).toBe('normal')
  })

  it('開き直した後も引き継ぐ', () => {
    store().setStyleDefaults({ bold: true })
    useCanvasStore.setState({ styleDefaults: initial })
    store().loadSavedStyleDefaults()
    expect(placeText().fontWeight).toBe('bold')
  })

  it('保存された値が壊れていたら、使わない', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ bold: 'yes' }))
    store().loadSavedStyleDefaults()
    expect(store().styleDefaults.bold).toBeUndefined()
    expect(placeText().fontWeight).toBe('normal')
  })
})

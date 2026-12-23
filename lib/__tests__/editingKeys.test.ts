import { beforeEach, describe, expect, it } from 'vitest'
import { fabric } from 'fabric'
import { installEditingKeys } from '@/lib/text/editingKeys'
import { setupCanvasContext } from '@/tests/canvasContext'

const keyUp = (keyCode: number) => {
  const event = new KeyboardEvent('keyup', { keyCode, ctrlKey: true })
  text.hiddenTextarea?.dispatchEvent(event)
}

let text: fabric.Textbox
let errors: unknown[]

setupCanvasContext()
beforeEach(() => {
  const canvas = new fabric.Canvas(document.createElement('canvas'))
  canvas.requestRenderAll = () => canvas
  text = new fabric.Textbox('あいう')
  canvas.add(text)
  canvas.setActiveObject(text)
  text.enterEditing()
  errors = []
  const collect = (e: ErrorEvent) => {
    e.preventDefault()
    errors.push(e.error)
  }
  window.addEventListener('error', collect)
  return () => window.removeEventListener('error', collect)
})

describe('文字を書いている間のキー', () => {
  it('文字を選ばずに ⌘X を押しても、例外にならない', () => {
    installEditingKeys()
    keyUp(88)
    expect(errors).toEqual([])
    expect(text.text).toBe('あいう')
    expect(text.isEditing).toBe(true)
  })

  it('⌘C は、これまでどおり効く', () => {
    installEditingKeys()
    text.selectAll()
    keyUp(67)
    expect(errors).toEqual([])
    expect((fabric as unknown as { copiedText: string }).copiedText).toBe('あいう')
  })
})

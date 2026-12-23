import { describe, it, expect } from 'vitest'
import { hasValue, sharedValue } from '../editor/selectionValues'

describe('選択中の要素の値', () => {
  it('要素ごとに違う値は、undefined になる', () => {
    expect(sharedValue({ fill: '#ff0000', mixed: ['fill'] }, 'fill')).toBeUndefined()
  })

  it('そろっている値は、そのまま返る', () => {
    expect(sharedValue({ fill: '#ff0000', opacity: 0, mixed: ['fill'] }, 'opacity')).toBe(0)
  })

  it('1つだけ選んでいるときの値は、そのまま返る', () => {
    expect(sharedValue({ fill: '#ff0000' }, 'fill')).toBe('#ff0000')
  })

  it('値がそろっていなくても、持っている要素があれば「ある」とみなす', () => {
    expect(hasValue({ bold: false, mixed: ['bold'] }, 'bold')).toBe(true)
  })

  it('どの要素も持たない値は「ない」とみなす', () => {
    expect(hasValue({ fill: '#ff0000' }, 'fontSize')).toBe(false)
  })
})

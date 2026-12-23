import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { setupComponentBoard } from '@/tests/componentBoard'
import GeometrySection from '@/components/properties/GeometrySection'
import { FillSection, StrokeSection, TextSection } from '@/components/properties/StyleSections'
import { readObjectProps } from '@/lib/editor/objectProps'
import { getSceneBox } from '@/lib/geometry/absolute'
import { useCanvasStore } from '@/lib/store'

vi.mock('@/lib/storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue(null),
}))

const store = () => useCanvasStore.getState()
const board = setupComponentBoard()

function Panel() {
  const props = useCanvasStore((s) => s.selectedObjectProps)
  if (!props) return null
  return (
    <>
      <FillSection props={props} />
      <StrokeSection props={props} />
      <TextSection props={props} />
      <GeometrySection props={props} />
    </>
  )
}

const IDS = ['a', 'b', 'c']
const read = (key: 'fill' | 'strokeWidth' | 'opacity') => IDS.map((id) => board.find(id)[key])
const field = (name: string) => screen.getByRole('textbox', { name })
const setEach = (
  key: 'fill' | 'strokeWidth' | 'opacity' | 'fontSize',
  values: (string | number)[]
) =>
  values.forEach((value, i) => {
    board.select(IDS[i])
    store().updateObjectProperty(key, value)
  })
const showAll = () => {
  board.select(...IDS)
  store().updateObjectProperty('isDashed', false)
  render(<Panel />)
}

beforeEach(() => {
  IDS.forEach((id, i) => board.shape(id, { left: i * 200, top: 0, width: 100, height: 60 }))
})

describe('色が要素ごとに違うとき', () => {
  it('不透明度を変えても、それぞれの色のまま薄くなり、塗りの無いものはそのまま', async () => {
    const user = userEvent.setup()
    setEach('fill', ['#E5484D', '#2E7DE1', 'transparent'])
    showAll()
    // 透け具合はそろっているため、その値を見せる
    expect(field('塗りの色の不透明度')).toHaveValue('100')
    await user.clear(field('塗りの色の不透明度'))
    await user.keyboard('50{Enter}')
    expect(read('fill')).toEqual([
      'rgba(229, 72, 77, 0.5)',
      'rgba(46, 125, 225, 0.5)',
      'transparent',
    ])
    await user.click(field('塗りの色の不透明度'))
    await user.keyboard('{ArrowUp}')
    expect(read('fill')).toEqual([
      'rgba(229, 72, 77, 0.51)',
      'rgba(46, 125, 225, 0.51)',
      'transparent',
    ])
  })

  it('透け具合も違うときは「混在」と見せ、↑↓ で要素ごとに増減する', async () => {
    const user = userEvent.setup()
    setEach('fill', ['#E5484D', 'rgba(46, 125, 225, 0.5)', '#2E7DE1'])
    showAll()
    expect(field('塗りの色の不透明度')).toHaveAttribute('placeholder', '混在')
    await user.click(field('塗りの色の不透明度'))
    await user.keyboard('{Shift>}{ArrowDown}{/Shift}')
    expect(read('fill')).toEqual([
      'rgba(229, 72, 77, 0.9)',
      'rgba(46, 125, 225, 0.4)',
      'rgba(46, 125, 225, 0.9)',
    ])
  })
})

describe('塗りの無いものだけを選んだとき', () => {
  it('不透明度を打っても、黒く塗られない', async () => {
    const user = userEvent.setup()
    setEach('fill', ['transparent', 'transparent', 'transparent'])
    showAll()
    await user.clear(field('塗りの色の不透明度'))
    await user.keyboard('50{Enter}')
    expect(read('fill')).toEqual(['transparent', 'transparent', 'transparent'])
    expect(field('塗りの色の不透明度')).toHaveValue('0')
  })
})

describe('数が要素ごとに違うとき', () => {
  it('↑↓ は要素ごとに増減し、最小と最大で止まる', async () => {
    const user = userEvent.setup()
    setEach('strokeWidth', [0, 4, 100])
    setEach('opacity', [0.05, 0.5, 1])
    setEach('fontSize', [16, 40, 400])
    showAll()
    const before = read('strokeWidth')
    await user.click(field('太さ'))
    await user.keyboard('{ArrowUp}')
    // 図形に入りきらない太さは、図形の大きさで止まる
    expect(read('strokeWidth')).toEqual([1, 5, before[2]])
    await user.click(field('不透明度'))
    await user.keyboard('{Shift>}{ArrowDown}{/Shift}')
    expect(read('opacity')).toEqual([0, 0.4, 0.9])
    await user.click(field('文字の大きさ'))
    await user.keyboard('{ArrowUp}')
    expect(IDS.map((id) => board.find(id).data?.label?.fontSize)).toEqual([17, 41, 400])
  })

  it('数を打つと、すべてがその値になる', async () => {
    const user = userEvent.setup()
    setEach('strokeWidth', [1, 4, 8])
    showAll()
    await user.type(field('太さ'), '3{Enter}')
    expect(read('strokeWidth')).toEqual([3, 3, 3])
  })

  it('位置・大きさ・角度・角丸も、要素ごとの値から変えられる', () => {
    const keys = ['cornerRadius', 'width', 'height', 'left', 'top', 'angle'] as const
    board.select(...IDS)
    keys.forEach((key) => {
      // まとめて選んでいる間の位置は選択の中での値のため、ボードの上での位置で比べる
      const valuesOf = () =>
        IDS.map((id) => {
          const obj = board.find(id)
          return key === 'left' || key === 'top'
            ? getSceneBox(obj)[key]
            : (readObjectProps(obj)[key] as number)
        })
      const before = valuesOf()
      act(() => store().updateObjectProperty(key, (value) => Number(value) + 1))
      valuesOf().forEach((value, i) => expect(value).toBeCloseTo(before[i] + 1))
    })
  })
})

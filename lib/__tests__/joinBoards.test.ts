import { describe, expect, it, vi } from 'vitest'
import type { CloudPage } from '@/lib/sync/cloudTypes'
import {
  createDeviceBoard,
  nextDeviceBoard,
  type DeviceBoard,
  type Stamp,
} from '@/lib/sync/deviceBoard'
import { copyIdOf, joinBoards } from '@/lib/sync/joinBoards'

const page = (id: string, rev: string, patch: Partial<CloudPage> = {}): CloudPage => ({
  id,
  name: id,
  rev,
  past: [],
  file: `page-${rev}.json`,
  images: [],
  ...patch,
})

// previous を取り込んだうえで、ページだけを変えた一覧
const next = (previous: DeviceBoard, ...pages: CloudPage[]): DeviceBoard =>
  nextDeviceBoard(previous, { ...previous, pages })
const start = (device: string, ...pages: CloudPage[]) => next(createDeviceBoard(device), ...pages)
const join = (...boards: DeviceBoard[]) => joinBoards('me', boards)
const revsOf = ({ pages }: DeviceBoard) => pages.map(({ id, rev }) => `${id}:${rev}`)

describe('一覧を合わせる', () => {
  it('一覧が無ければ、空から始める', () => {
    expect(join()).toMatchObject({ device: 'me', pages: [], components: [], seen: {} })
  })

  it('取り込んだうえで変えたものだけを残す', () => {
    const a = start('a', page('p', '1'))
    const b = next(joinBoards('b', [a]), page('p', '2', { past: ['1'] }))
    expect(revsOf(join(a, b))).toEqual(['p:2'])
    expect(revsOf(join(b, a))).toEqual(['p:2'])
  })

  it('取り込んだうえで消したページは、戻らない', () => {
    const a = start('a', page('p', '1'), page('q', '1'))
    const b = next(joinBoards('b', [a]), page('q', '1'))
    expect(revsOf(join(a, b))).toEqual(['q:1'])
  })

  it('別々に描いたページは分け、どの順で合わせても同じ結果にする', () => {
    const base = start('a', page('p', '1'))
    const a = next(base, page('p', '2a', { past: ['1'] }))
    const b = next(joinBoards('b', [base]), page('p', '2b', { past: ['1'] }))
    const joined = join(a, b)
    const loser = joined.pages[0].rev === '2a' ? '2b' : '2a'
    expect(joined.pages.map(({ id, name }) => [id, name])).toEqual([
      ['p', 'p'],
      [copyIdOf(loser), 'p (2)'],
    ])
    expect(joined.pages[0].past).toContain(loser)
    expect(join(b, a)).toMatchObject({ pages: joined.pages, stamps: joined.stamps })
  })

  it('続きのある前の版は、名前だけを後から変えていても、別のページにしない', () => {
    const page1 = page('p', '1')
    const pageA = page('p', '2a', { past: ['1'] })
    vi.useFakeTimers({ now: 1000 })
    const base = start('a', page1)
    const b = joinBoards('b', [base])
    const a = next(base, pageA)
    vi.setSystemTime(2000)
    const c = next(joinBoards('c', [a]), page('p', '3a', { past: ['2a', '1'] }))
    vi.setSystemTime(3000)
    const renamed = next(a, { ...pageA, name: '新しい名前' })
    vi.setSystemTime(4000)
    const drawn = next(b, page('p', '2b', { past: ['1'] }))
    vi.useRealTimers()
    const joined = join(renamed, drawn, c)
    expect(joined.pages.map(({ id, name, rev }) => [id, name, rev])).toEqual([
      ['p', '新しい名前', '2b'],
      [copyIdOf('3a'), '新しい名前 (2)', '3a'],
    ])
    expect(joined.pages[0].past).toEqual(expect.arrayContaining(['2a', '3a']))
    expect(join(c, drawn, renamed).pages).toEqual(joined.pages)
  })

  it('空のページと描いたページが重なったら、描いた方だけを残す', () => {
    const a = start('a', page('p', 'drawn'))
    const b = start('b', page('p', 'empty', { isEmpty: true }))
    expect(revsOf(join(a, b))).toEqual(['p:drawn'])
    expect(revsOf(join(b, a))).toEqual(['p:drawn'])
  })

  it('ページを消した端末を通して、互いに相手の名前を置き換えたように見えても、新しい方を使う', () => {
    const stamp = (by: string, at: number): Stamp[] => [{ by, at }]
    const named = (device: string, name: string, at: number): DeviceBoard => {
      const board = start(device, page('p', '1', { name }))
      const stamps = { ...board.stamps, 'page/p': { body: stamp('c', 9), name: stamp(device, at) } }
      return { ...board, seen: { a: 5, b: 6, c: 9 }, stamps }
    }
    const joined = join(named('a', '古い名前', 5), named('b', '新しい名前', 6))
    expect(joined.pages.map(({ name }) => name)).toEqual(['新しい名前'])
  })
})

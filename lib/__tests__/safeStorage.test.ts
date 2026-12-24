import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  listKeys,
  readItem,
  readJson,
  removeItem,
  toWriteError,
  writeItem,
  writeJson,
} from '../dom/safeStorage'
import { useCanvasStore } from '../store'
import { createEmptyTokensData } from '../tokens/tokenConstants'

const FULL = new DOMException('full', 'QuotaExceededError')
const DENIED = new DOMException('denied', 'SecurityError')

const failToWrite = () =>
  vi.mocked(localStorage.setItem).mockImplementation(() => {
    throw FULL
  })
// ブラウザの設定で、サイトデータの保存を禁じられている状態
const denyAccess = () =>
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    get: () => {
      throw DENIED
    },
  })

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
})

describe('localStorage の読み書き', () => {
  it('書いた内容を読み、消せる', () => {
    expect(writeItem('a', '1')).toBeNull()
    expect(writeJson('b', { size: 2 })).toBeNull()
    expect([readItem('a'), readJson('b'), listKeys()]).toEqual(['1', { size: 2 }, ['a', 'b']])
    removeItem('a')
    expect(readItem('a')).toBeNull()
  })

  it('無い内容や、壊れた内容は、無いものとして読む', () => {
    localStorage.setItem('broken', '{')
    expect([readJson('none'), readJson('broken')]).toEqual([null, null])
  })

  it('容量がいっぱいで書けないときは、その理由を返す', () => {
    failToWrite()
    const error = writeItem('a', '1')
    expect(error).toBe(FULL)
    expect(toWriteError(error)).toBe('full')
  })

  it('大きすぎて文字列にできないときも、容量の問題として扱う', () => {
    const huge = {
      toJSON: () => {
        throw new RangeError('Invalid string length')
      },
    }
    expect(toWriteError(writeJson('a', huge))).toBe('full')
  })

  it('保存を禁じられていても、例外にしない', () => {
    denyAccess()
    expect([readItem('a'), readJson('a'), listKeys()]).toEqual([null, null, []])
    expect(() => removeItem('a')).not.toThrow()
    const error = writeItem('a', '1')
    expect(error).toBe(DENIED)
    expect(toWriteError(error)).toBe('blocked')
  })
})

describe('設定を残せないとき', () => {
  const store = () => useCanvasStore.getState()

  beforeEach(() =>
    useCanvasStore.setState({
      gridEnabled: false,
      nudgeAmount: 10,
      tokensData: createEmptyTokensData(),
    })
  )

  it.each([
    ['容量がいっぱいでも', failToWrite],
    ['保存を禁じられていても', denyAccess],
  ])('%s、画面の切り替えは最後まで終わる', (_label, breakStorage) => {
    store().loadSavedTheme()
    store().loadSavedCanvasBackground()
    const { theme, canvasBackground } = store()
    breakStorage()
    store().setThemeChoice(theme === 'dark' ? 'light' : 'dark')
    expect(store().theme).not.toBe(theme)
    expect(store().canvasBackground).not.toBe(canvasBackground)
    store().toggleGrid()
    store().setNudgeAmount(25)
    store().setStyleDefaults({ strokeWidth: 7 })
    store().addToken({ name: 'main', collectionId: 'default', type: 'color' })
    expect(store()).toMatchObject({ gridEnabled: true, nudgeAmount: 25 })
    expect(store().styleDefaults.strokeWidth).toBe(7)
    expect(store().tokensData.tokens.map((t) => t.name)).toEqual(['main'])
  })

  it('保存を禁じられていても、ボードを開ける', () => {
    denyAccess()
    const loaders = Object.entries(store()).filter(([name]) => name.startsWith('loadSaved'))
    expect(loaders.length).toBeGreaterThan(5)
    loaders.forEach(([, load]) => expect(load as () => unknown).not.toThrow())
  })
})

describe('以前の版の設定の引き継ぎ', () => {
  const openAgain = async () => {
    vi.resetModules()
    await import('../store')
  }

  it('新しい名前に写しきれなかったら、次に開いたときにもう一度試す', async () => {
    localStorage.setItem('figma-clone-pages', '以前の内容')
    const { getMockImplementation } = vi.mocked(localStorage.setItem)
    const write = getMockImplementation()!
    vi.mocked(localStorage.setItem).mockImplementation((key, value) => {
      if (key === 'twb-pages') throw FULL
      write(key, value)
    })
    await openAgain()
    expect(readItem('twb-pages')).toBeNull()

    vi.mocked(localStorage.setItem).mockImplementation(write)
    await openAgain()
    expect(readItem('twb-pages')).toBe('以前の内容')
  })
})

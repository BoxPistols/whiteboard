import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Page } from '../storeHelpers'

type Step = 'open' | 'get' | 'put'

interface FakeRequest {
  result?: unknown
  error: DOMException | null
  onsuccess?: () => void
  onerror?: () => void
}

// 保存に使う機能だけを持つ、IndexedDB の代わり。failing に入れた段階を失敗させる
const createFakeDB = () => {
  const records = new Map<string, unknown>()
  const failing = new Map<Step, DOMException>()

  const transaction = () => {
    const request: FakeRequest = { error: null }
    const tx = {
      error: null as DOMException | null,
      oncomplete: () => {},
      onabort: () => {},
      objectStore: () => ({
        get: (key: string) => run('get', () => structuredClone(records.get(key))),
        put: (value: unknown, key: string) =>
          run('put', () => records.set(key, structuredClone(value))),
      }),
    }
    const run = (step: Step, action: () => unknown) => {
      const error = failing.get(step)
      setTimeout(() => {
        if (error) {
          tx.error = error
          tx.onabort()
          return
        }
        request.result = action()
        tx.oncomplete()
      })
      return request
    }
    return tx
  }

  const open = () => {
    const request: FakeRequest = { error: null, result: { transaction } }
    setTimeout(() => {
      request.error = failing.get('open') ?? null
      if (request.error) request.onerror?.()
      else request.onsuccess?.()
    })
    return request
  }
  return { records, failing, api: { open } }
}

const page = (id: string, name: string, canvasData: string | null = null): Page => ({
  id,
  name,
  canvasData,
  layers: [],
})
const LOST = new DOMException('lost', 'UnknownError')
const FULL = new DOMException('full', 'QuotaExceededError')

let db: ReturnType<typeof createFakeDB>

// 画面を開き直した（または別のタブで開いた）状態にする
const openTab = async () => {
  vi.resetModules()
  const storage = await import('../storage')
  const statuses: string[] = []
  storage.onSaveStatusChange((status, error) => statuses.push(error ?? status))
  return { ...storage, statuses }
}

beforeEach(() => {
  db = createFakeDB()
  vi.stubGlobal('indexedDB', db.api)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('ページの保存', () => {
  it('保存した内容を、開き直しても読める', async () => {
    const tab = await openTab()
    expect(await tab.loadPagesFromDB()).toBeNull()
    await tab.savePagesToDB([page('a', '1', 'A')])
    expect(tab.statuses).toEqual(['saving', 'saved'])
    expect(await (await openTab()).loadPagesFromDB()).toEqual([page('a', '1', 'A')])
  })

  it('書けない間は控えに残し、開き直すとその続きから始まる', async () => {
    const tab = await openTab()
    await tab.loadPagesFromDB()
    await tab.savePagesToDB([page('a', '1', '前')])
    db.failing.set('put', LOST)
    await tab.savePagesToDB([page('a', '1', '後')])
    expect(tab.statuses.at(-1)).toBe('saved')

    db.failing.clear()
    const next = await openTab()
    expect(await next.loadPagesFromDB()).toEqual([page('a', '1', '後')])
    await next.savePagesToDB([page('a', '1', '続き')])
    expect(db.records.get('all')).toEqual([page('a', '1', '続き')])
    expect(localStorage.length).toBe(0)
  })

  it('控えも残せないときは、容量が足りないことを知らせる', async () => {
    const tab = await openTab()
    await tab.loadPagesFromDB()
    db.failing.set('put', FULL)
    vi.mocked(localStorage.setItem).mockImplementation(() => {
      throw FULL
    })
    await expect(tab.savePagesToDB([page('a', '1', 'A')])).rejects.toBe(FULL)
    expect(tab.statuses).toEqual(['saving', 'full'])
  })

  it('前の内容を読めなかったときは、上書きせずに別に控え、次に開いたとき両方そろえる', async () => {
    const first = await openTab()
    await first.loadPagesFromDB()
    await first.savePagesToDB([page('a', '1', '前から')])

    db.failing.set('get', LOST)
    const blind = await openTab()
    expect(await blind.loadPagesFromDB()).toBeNull()
    db.failing.clear()
    await blind.savePagesToDB([page('a', '1', '新しく描いた')])
    expect(blind.statuses.at(-1)).toBe('unreadable')
    expect(db.records.get('all')).toEqual([page('a', '1', '前から')])

    const pages = await (await openTab()).loadPagesFromDB()
    expect(pages?.map((p) => [p.name, p.canvasData])).toEqual([
      ['1', '前から'],
      ['1 (2)', '新しく描いた'],
    ])
    expect(db.records.get('all')).toEqual(pages)
    expect(localStorage.length).toBe(0)
  })

  it('以前の版が localStorage に残したページを引き継ぐ', async () => {
    localStorage.setItem('twb-pages', JSON.stringify([page('page-1', 'メモ', 'A')]))
    expect(await (await openTab()).loadPagesFromDB()).toEqual([page('page-1', 'メモ', 'A')])
    expect(db.records.get('all')).toEqual([page('page-1', 'メモ', 'A')])
    expect(localStorage.getItem('twb-pages')).toBeNull()
  })

  it('古い保存のやり直しが、後から保存した内容を上書きしない', async () => {
    const tab = await openTab()
    await tab.loadPagesFromDB()
    db.failing.set('put', LOST)
    const older = tab.savePagesToDB([page('a', '1', '古い')])
    await new Promise((resolve) => setTimeout(resolve, 20))
    db.failing.clear()
    await tab.savePagesToDB([page('a', '1', '新しい')])
    await older
    expect(db.records.get('all')).toEqual([page('a', '1', '新しい')])
    expect(tab.statuses.at(-1)).toBe('saved')
  })

  it('IndexedDB が無くても保存できる', async () => {
    vi.stubGlobal('indexedDB', undefined)
    const tab = await openTab()
    await tab.loadPagesFromDB()
    await tab.savePagesToDB([page('a', '1', 'A')])
    expect(tab.statuses.at(-1)).toBe('saved')
    expect(await (await openTab()).loadPagesFromDB()).toEqual([page('a', '1', 'A')])
  })
})

describe('別のタブとの連絡', () => {
  it('保存したことを、ほかのタブにだけ知らせる', async () => {
    const here = await openTab()
    const there = await openTab()
    const onHere = vi.fn()
    const onThere = vi.fn()
    here.onSavedElsewhere(onHere)
    there.onSavedElsewhere(onThere)
    await here.savePagesToDB([page('a', '1')])
    await here.saveLibraryRecord('components', [])
    await vi.waitFor(() => expect(onThere).toHaveBeenCalledTimes(2))
    expect(onThere.mock.calls).toEqual([['pages'], ['library']])
    expect(onHere).not.toHaveBeenCalled()
  })
})

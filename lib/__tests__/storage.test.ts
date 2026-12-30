import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Page } from '../storeHelpers'

type Step = 'open' | 'get' | 'put'

interface FakeRequest {
  result?: unknown
  error: DOMException | null
  onsuccess?: () => void
  onerror?: () => void
}

// 保存に使う機能だけを持つ、IndexedDB の代わり。failing に入れた段階を失敗させ、
// isStuck の間に始めた読み書きは、終わらせずに残す
const createFakeDB = () => {
  const records = new Map<string, unknown>()
  const failing = new Map<Step, DOMException>()
  const stuck: (() => void)[] = []

  const transaction = () => {
    let isDone = false
    let isCommittedEarly = false
    const request: FakeRequest = {
      error: null,
      get result() {
        if (!isDone) throw new DOMException('not finished', 'InvalidStateError')
        return value
      },
    }
    let value: unknown
    const tx = {
      error: null as DOMException | null,
      oncomplete: () => {},
      onabort: () => {},
      // 大きすぎるときは、頼んだ時点で打ち切られていて、確定させられない
      commit: () => {
        if (failing.get('put') === TOO_LARGE) throw new DOMException('done', 'InvalidStateError')
        isCommittedEarly = true
      },
      objectStore: () => ({
        get: (key: string) => run('get', () => structuredClone(records.get(key))),
        put: (value: unknown, key: string) =>
          run('put', () => records.set(key, structuredClone(value))),
      }),
    }
    const run = (step: Step, action: () => unknown) => {
      const error = failing.get(step)
      const finish = () => {
        if (error) {
          tx.error = error
          tx.onabort()
          return
        }
        value = action()
        const succeed = () => {
          isDone = true
          request.onsuccess?.()
        }
        // Chrome では、大きな内容を読むときに確定を急ぐと、結果より先に complete が届く
        if (step === 'get' && isCommittedEarly) {
          tx.oncomplete()
          succeed()
          return
        }
        succeed()
        tx.oncomplete()
      }
      if (fake.isStuck) stuck.push(finish)
      else setTimeout(finish)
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
  const fake = { records, failing, stuck, isStuck: false, api: { open } }
  return fake
}

const page = (id: string, name: string, canvasData: string | null = null): Page => ({
  id,
  name,
  canvasData,
  layers: [],
})
const LOST = new DOMException('lost', 'UnknownError')
const FULL = new DOMException('full', 'QuotaExceededError')
const TOO_LARGE = new DOMException('The value is too large (size=2, max=1)', 'UnknownError')

let db: ReturnType<typeof createFakeDB>

// 画面を開き直した（または別のタブで開いた）状態にする
const openTab = async () => {
  vi.resetModules()
  const storage = await import('../storage')
  const statuses: string[] = []
  storage.onSaveStatusChange((record, error) =>
    statuses.push(`${record === 'pages' ? '' : `${record}:`}${error ?? 'saved'}`)
  )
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
    expect(tab.statuses).toEqual(['saved'])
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
    expect(tab.statuses).toEqual(['full'])
  })

  it('1件の上限を超えたときは、やり直さずに控えへ回す', async () => {
    const tab = await openTab()
    await tab.loadPagesFromDB()
    db.failing.set('put', TOO_LARGE)
    const open = vi.spyOn(db.api, 'open')
    await tab.savePagesToDB([page('a', '1', 'A')])
    expect(open).not.toHaveBeenCalled()
    expect(tab.statuses).toEqual(['saved'])
    expect(await (await openTab()).loadPagesFromDB()).toEqual([page('a', '1', 'A')])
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

  it('読めなかったタブどうしは、内容をそろえる。読めたタブは、開き直すまで合わせない', async () => {
    const normal = await openTab()
    await normal.loadPagesFromDB()
    await normal.savePagesToDB([page('a', '1', '前から')])

    db.failing.set('get', LOST)
    const first = await openTab()
    await first.loadPagesFromDB()
    await first.savePagesToDB([page('a', '1', '描いた')])
    const second = await openTab()
    expect(await second.loadPagesFromDB()).toEqual([page('a', '1', '描いた')])
    const heard = vi.fn()
    second.onSavedElsewhere(heard)
    db.failing.clear()
    await first.savePagesToDB([page('a', '1', '描き足した')])
    await vi.waitFor(() => expect(heard).toHaveBeenCalledWith('pages'))
    expect(await second.loadPagesFromDB()).toEqual([page('a', '1', '描き足した')])
    await second.savePagesToDB([page('a', '1', '描き足した'), page('b', '2', '別のタブで')])
    expect(await normal.loadPagesFromDB()).toEqual([page('a', '1', '前から')])

    const pages = await (await openTab()).loadPagesFromDB()
    expect(pages?.map((p) => p.canvasData)).toEqual(['前から', '描き足した', '別のタブで'])
    expect(localStorage.length).toBe(0)
  })

  it('控えを合わせたことを、開いたままのほかのタブに知らせる', async () => {
    const normal = await openTab()
    await normal.loadPagesFromDB()
    await normal.savePagesToDB([page('a', '1', '前から')])
    db.failing.set('get', LOST)
    const blind = await openTab()
    await blind.loadPagesFromDB()
    await blind.savePagesToDB([page('b', '2', '読めないタブで')])
    db.failing.clear()
    await new Promise((resolve) => setTimeout(resolve, 20))

    const heard = vi.fn()
    normal.onSavedElsewhere(heard)
    await (await openTab()).loadPagesFromDB()
    await vi.waitFor(() => expect(heard).toHaveBeenCalledWith('pages'))
    expect(await normal.loadPagesFromDB()).toHaveLength(2)
  })

  it('IndexedDB が無くても、部品をすべて消したことが、ほかのタブに伝わる', async () => {
    vi.stubGlobal('indexedDB', undefined)
    const tabs = [await openTab(), await openTab()]
    await tabs[0].loadLibraryRecord('components')
    await tabs[0].saveLibraryRecord('components', [{ id: 'x' }])
    expect(await tabs[1].loadLibraryRecord('components')).toEqual([{ id: 'x' }])
    await tabs[0].saveLibraryRecord('components', [])
    expect(await tabs[1].loadLibraryRecord('components')).toEqual([])
  })

  it('控えを合わせている間に、読めなかったタブが書き足した分は消さない', async () => {
    db.failing.set('get', LOST)
    const blind = await openTab()
    await blind.loadPagesFromDB()
    await blind.savePagesToDB([page('a', '1', 'A')])
    db.failing.clear()

    const tab = await openTab()
    const put = vi.spyOn(db.records, 'set').mockImplementationOnce(function (key, value) {
      void blind.savePagesToDB([page('a', '1', 'A の続き')])
      return Map.prototype.set.call(db.records, key, value) as typeof db.records
    })
    await tab.loadPagesFromDB()
    expect(put).toHaveBeenCalled()
    const pages = await (await openTab()).loadPagesFromDB()
    expect(pages?.map((p) => p.canvasData)).toEqual(['A', 'A の続き'])
  })

  it('読めなかったタブが同じ内容を控え直しても、開くたびにページが増えることはない', async () => {
    db.records.set('all', [page('a', '1', '前から')])
    db.failing.set('get', LOST)
    const blind = await openTab()
    await blind.loadPagesFromDB()
    db.failing.clear()
    for (let i = 0; i < 3; i += 1) {
      await blind.savePagesToDB([page('a', '1', 'A')])
      expect(await (await openTab()).loadPagesFromDB()).toHaveLength(2)
    }
  })

  it('読めない間に開き直しても、続きから描けて、ページは増えない', async () => {
    db.failing.set('get', LOST)
    const first = await openTab()
    await first.loadPagesFromDB()
    await first.savePagesToDB([page('a', '1', 'A')])
    const second = await openTab()
    expect(await second.loadPagesFromDB()).toEqual([page('a', '1', 'A')])
    await second.savePagesToDB([page('a', '1', 'A の続き')])
    expect(await (await openTab()).loadPagesFromDB()).toEqual([page('a', '1', 'A の続き')])
  })

  it('何も残せないブラウザでは、開いたときに、保存できないことを知らせる', async () => {
    db.failing.set('open', LOST)
    vi.mocked(localStorage.setItem).mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError')
    })
    const tab = await openTab()
    expect(await tab.loadPagesFromDB()).toBeNull()
    expect(tab.statuses).toEqual(['blocked'])
  })

  it('開いた後の読み直しに失敗したら、空だったことにしない', async () => {
    const tab = await openTab()
    await tab.savePagesToDB([page('a', '1', 'A')])
    await tab.loadPagesFromDB()
    db.failing.set('get', LOST)
    await expect(tab.loadPagesFromDB()).rejects.toBe(LOST)
    db.failing.clear()
    expect(await tab.loadPagesFromDB()).toEqual([page('a', '1', 'A')])
  })

  it('以前の版が localStorage に残したページを引き継ぐ', async () => {
    localStorage.setItem('twb-pages', JSON.stringify([page('page-1', 'メモ', 'A')]))
    expect(await (await openTab()).loadPagesFromDB()).toEqual([page('page-1', 'メモ', 'A')])
    expect(db.records.get('all')).toEqual([page('page-1', 'メモ', 'A')])
    expect(localStorage.getItem('twb-pages')).toBeNull()
  })

  it('控えと合わせた内容を書けなくても、読めた内容は開く。書けたら控えを消す', async () => {
    const first = await openTab()
    await first.loadPagesFromDB()
    await first.savePagesToDB([page('a', '1', '前から')])
    localStorage.setItem('twb-pages', JSON.stringify([page('b', '2', '控え')]))
    const both = [page('a', '1', '前から'), page('b', '2', '控え')]

    db.failing.set('put', FULL)
    vi.mocked(localStorage.setItem).mockImplementation(() => {
      throw FULL
    })
    const tab = await openTab()
    expect(await tab.loadPagesFromDB()).toEqual(both)
    expect(tab.statuses).toEqual(['full'])
    expect(localStorage.getItem('twb-pages')).not.toBeNull()

    db.failing.clear()
    await tab.savePagesToDB(both)
    expect(tab.statuses.at(-1)).toBe('saved')
    expect(localStorage.getItem('twb-pages')).toBeNull()
    expect(await (await openTab()).loadPagesFromDB()).toEqual(both)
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

describe('書き終える前に閉じたとき', () => {
  // 保存を始めたまま、書き込みが終わっていない状態にする
  const startSaving = async (...contents: string[]) => {
    const tab = await openTab()
    await tab.loadPagesFromDB()
    db.isStuck = true
    contents.forEach((content) => void tab.savePagesToDB([page('a', '1', content)]))
    await vi.waitFor(() => expect(db.stuck).toHaveLength(contents.length))
    db.isStuck = false
    return tab
  }

  it('控えに残し、開き直すとその続きから始まる', async () => {
    const tab = await startSaving('A')
    expect(tab.keepUnsaved()).toBe(true)
    expect(await (await openTab()).loadPagesFromDB()).toEqual([page('a', '1', 'A')])
  })

  it('閉じずに書き終えたら、控えを消す', async () => {
    const tab = await startSaving('A')
    tab.keepUnsaved()
    db.stuck.forEach((finish) => finish())
    await vi.waitFor(() => expect(tab.statuses.at(-1)).toBe('saved'))
    expect(localStorage.length).toBe(0)
    expect(tab.keepUnsaved()).toBe(true)
    expect(localStorage.length).toBe(0)
  })

  it('先に始めた保存が終わっても、後の分の控えは残す', async () => {
    const tab = await startSaving('古い', '新しい')
    tab.keepUnsaved()
    db.stuck[0]()
    await new Promise((resolve) => setTimeout(resolve))
    expect(await (await openTab()).loadPagesFromDB()).toEqual([page('a', '1', '新しい')])
  })

  it('控えきれないときは、そのことを返す', async () => {
    const tab = await startSaving('A')
    vi.mocked(localStorage.setItem).mockImplementation(() => {
      throw FULL
    })
    expect(tab.keepUnsaved()).toBe(false)
  })
})

describe('控えた後に、控えを知らない所で保存されたとき', () => {
  const names = (pages: Page[] | null) => pages?.map((p) => `${p.name}:${p.canvasData}`)
  // A を保存した後に B を描き、書き終える前に閉じる
  const closeWhileSaving = async (isWritten: boolean) => {
    const tab = await openTab()
    await tab.loadPagesFromDB()
    await tab.savePagesToDB([page('a', '1', 'A'), page('b', '2', '-')])
    db.isStuck = true
    void tab.savePagesToDB([page('a', '1', 'B'), page('b', '2', '-')])
    await vi.waitFor(() => expect(db.stuck).toHaveLength(1))
    db.isStuck = false
    tab.keepUnsaved()
    const copy = localStorage.getItem('twb-pages-latest')!
    if (!isWritten) return
    // 書き終えたが、控えを消す前に閉じた
    db.stuck[0]()
    await vi.waitFor(() => expect(localStorage.getItem('twb-pages-latest')).toBeNull())
    localStorage.setItem('twb-pages-latest', copy)
  }
  const open = async () => names(await (await openTab()).loadPagesFromDB())

  it.each([true, false])(
    'ほかで保存されていなければ、ページは増えない（%s）',
    async (isWritten) => {
      await closeWhileSaving(isWritten)
      expect(await open()).toEqual(['1:B', '2:-'])
      expect(await open()).toEqual(['1:B', '2:-'])
    }
  )

  it.each([true, false])('同じページが変わっていたら、両方を残す（%s）', async (isWritten) => {
    await closeWhileSaving(isWritten)
    db.records.set('all', [page('a', '1', 'C'), page('b', '2', '-')])
    const opened = await open()
    expect(opened?.slice(0, 2)).toEqual(['1:C', '2:-'])
    expect(opened?.slice(2).map((name) => name.split(':')[1])).toEqual(['B'])
    // 合わせた内容を書き終えたので、もう増えない
    expect(await open()).toEqual(opened)
    expect(localStorage.length).toBe(0)
  })

  it('別のページが変わっていたら、それぞれの新しい方をそろえる', async () => {
    await closeWhileSaving(false)
    db.records.set('all', [page('a', '1', 'A'), page('b', '2', 'C'), page('c', '3', 'D')])
    expect(await open()).toEqual(['1:B', '2:C', '3:D'])
  })

  it('控えがあっても、保存した内容を確かめられなければ、上書きしない', async () => {
    await closeWhileSaving(false)
    db.records.set('all', [page('a', '1', 'A'), page('c', '3', 'C')])

    db.failing.set('get', LOST)
    const blind = await openTab()
    expect(names(await blind.loadPagesFromDB())).toEqual(['1:B', '2:-'])
    expect(blind.statuses).toEqual(['unreadable'])
    db.failing.clear()
    await blind.savePagesToDB([page('a', '1', 'B の続き'), page('b', '2', '-')])
    expect(await open()).toEqual(['1:B', '2:-', '3:C', '1 (2):B の続き'])
  })

  it('控えの続きから描いた分を、控えと並べて置く空きが無ければ、控えと置き換える', async () => {
    await closeWhileSaving(false)
    db.failing.set('open', LOST)
    const blind = await openTab()
    await blind.loadPagesFromDB()
    const setItem = vi.mocked(localStorage.setItem).getMockImplementation()!
    vi.mocked(localStorage.setItem).mockImplementation((key, value) => {
      if (key === 'twb-pages' && localStorage.getItem('twb-pages-latest')) throw FULL
      setItem(key, value)
    })
    await blind.savePagesToDB([page('a', '1', 'B の続き'), page('b', '2', '-')])
    expect(blind.statuses.at(-1)).toBe('unreadable')
    expect(names(await (await openTab()).loadPagesFromDB())).toEqual(['1:B の続き', '2:-'])
  })

  it('印の無い、以前の形の控えも読める', async () => {
    db.records.set('all', [page('a', '1', 'A')])
    localStorage.setItem('twb-pages-latest', JSON.stringify([page('a', '1', 'B')]))
    expect(await open()).toEqual(['1:B'])
  })
})

describe('クラウドとの同期の控え', () => {
  it('ページとは別に保存し、開き直しても読める', async () => {
    const tab = await openTab()
    await tab.savePagesToDB([page('a', '1')])
    await tab.saveSyncRecord({ board: 'x' })
    const next = await openTab()
    expect(await next.loadSyncRecord()).toEqual({ board: 'x' })
    expect(await next.loadPagesFromDB()).toEqual([page('a', '1')])
  })

  it('手元の保存が終わるのを待てる。待っている間に始まった分も待つ', async () => {
    const tab = await openTab()
    await tab.loadPagesFromDB()
    void tab.savePagesToDB([page('a', '1', '前')])
    const waiting = tab.waitForSaves()
    void tab.savePagesToDB([page('a', '1', '後')])
    await waiting
    expect(db.records.get('all')).toEqual([page('a', '1', '後')])
  })

  it('保存できていなければ、直るまで失敗になる', async () => {
    const tab = await openTab()
    await tab.loadPagesFromDB()
    db.failing.set('put', FULL)
    vi.mocked(localStorage.setItem).mockImplementation(() => {
      throw FULL
    })
    await expect(tab.savePagesToDB([page('a', '1')])).rejects.toBe(FULL)
    await expect(tab.waitForSaves()).rejects.toBe(FULL)
    db.failing.clear()
    await tab.savePagesToDB([page('a', '1')])
    await expect(tab.waitForSaves()).resolves.toBeUndefined()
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

  it('書き終える前に閉じたタブが控えを残したことも知らせる', async () => {
    const onSaved = vi.fn()
    const unlisten = (await openTab()).onSavedElsewhere(onSaved)
    const change = (key: string, newValue: string | null) =>
      window.dispatchEvent(new StorageEvent('storage', { key, newValue }))
    change('twb-pages-latest', '[]')
    change('twb-library-components-latest', '[]')
    // 控えを消したことと、ほかの設定の変更は知らせない
    change('twb-pages-latest', null)
    change('twb-theme', 'dark')
    expect(onSaved.mock.calls).toEqual([['pages'], ['library']])
    unlisten()
    change('twb-pages-latest', '[]')
    expect(onSaved).toHaveBeenCalledTimes(2)
  })
})

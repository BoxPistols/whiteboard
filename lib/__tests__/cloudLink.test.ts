import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  forgetCloudLink,
  forgetRemovedIds,
  linkCloud,
  pauseCloudLink,
  readCloudLink,
  readRemovedIds,
  trackRemovals,
} from '@/lib/sync/cloudLink'
import type { CloudAccount } from '@/lib/sync/cloudTypes'

const TARO: CloudAccount = { place: 'oneDrive', id: 'taro', name: 'taro@example.com' }
const HANAKO: CloudAccount = { place: 'oneDrive', id: 'hanako', name: 'hanako@example.com' }
const items = (...ids: string[]) => ids.map((id) => ({ id }))
const removed = () => [...readRemovedIds()].sort()

beforeEach(() => localStorage.clear())

describe('localStorage に書けないとき', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    linkCloud(TARO)
  })
  afterEach(() => vi.restoreAllMocks())

  const failToWrite = () => {
    throw new DOMException('full', 'QuotaExceededError')
  }
  const block = () => vi.mocked(localStorage.setItem).mockImplementation(failToWrite)

  it('つなげなかったことを伝え、前のつながりと、消した覚えは残す', () => {
    trackRemovals(items('a'), [])
    block()
    expect(() => linkCloud(HANAKO)).toThrow(expect.objectContaining({ kind: 'unsaved' }))
    expect(readCloudLink()?.account).toEqual(TARO)
    expect(removed()).toEqual(['a'])
  })

  it('同期をやめることは必ずできる', () => {
    block()
    pauseCloudLink()
    expect(readCloudLink()?.isActive ?? false).toBe(false)
  })

  it('消した覚えは、次に書けるまで、この画面で覚えておく', () => {
    vi.mocked(localStorage.setItem).mockImplementationOnce(failToWrite)
    trackRemovals(items('a'), [])
    expect(localStorage.getItem('twb-cloud-removed')).toBeNull()
    expect(removed()).toEqual(['a'])
    trackRemovals(items('b'), [])
    expect(JSON.parse(localStorage.getItem('twb-cloud-removed') ?? '[]')).toEqual(['a', 'b'])
    forgetRemovedIds(new Set(['a', 'b']))
    expect(removed()).toEqual([])
  })
})

describe('つながり', () => {
  it.each(['firebase', 'oneDrive', 'folder'] as const)('つないだ先を覚える（%s）', (place) => {
    linkCloud({ ...TARO, place })
    expect(readCloudLink()?.account.place).toBe(place)
  })

  it('同じアカウントでつなぎ直すと、続きからになる', () => {
    const { id } = linkCloud(TARO)
    pauseCloudLink()
    expect(readCloudLink()).toEqual({ id, account: TARO, isActive: false })
    expect(linkCloud(TARO)).toEqual({ id, account: TARO, isActive: true })
  })

  it('別のアカウントなら、前の控えと、消した覚えを使わない', () => {
    const { id } = linkCloud(TARO)
    trackRemovals(items('a'), [])
    expect(linkCloud(HANAKO).id).not.toBe(id)
    expect(removed()).toEqual([])
  })

  it('つなぐ先が違えば、同じ ID でも別のものとする', () => {
    const { id } = linkCloud(TARO)
    expect(linkCloud({ ...TARO, place: 'folder' }).id).not.toBe(id)
  })

  it('つなぐ先の記録が無い、以前の版のつながりは、OneDrive とする', () => {
    const { place: _place, ...account } = TARO
    localStorage.setItem('twb-cloud', JSON.stringify({ id: 'a', account, isActive: true }))
    expect(readCloudLink()?.account).toEqual(TARO)
  })

  it('壊れた記録は、つながっていないものとする', () => {
    localStorage.setItem('twb-cloud', '{"id":1}')
    expect(readCloudLink()).toBeNull()
  })
})

describe('消した覚え', () => {
  it('つないでいる間に消したものを覚え、戻したら外す', () => {
    trackRemovals(items('a'), [])
    expect(removed()).toEqual([])

    linkCloud(TARO)
    trackRemovals(items('a', 'b', 'c'), items('c'))
    expect(removed()).toEqual(['a', 'b'])
    trackRemovals(items('c'), items('a', 'c'))
    expect(removed()).toEqual(['b'])
  })

  it('サインアウトしている間に消したものも覚える', () => {
    linkCloud(TARO)
    pauseCloudLink()
    trackRemovals(items('a'), [])
    expect(removed()).toEqual(['a'])
  })

  it('伝え終えたものだけを忘れる', () => {
    linkCloud(TARO)
    trackRemovals(items('a', 'b'), [])
    forgetRemovedIds(new Set(['a', 'x']))
    expect(removed()).toEqual(['b'])
    forgetCloudLink()
    expect(removed()).toEqual([])
  })
})

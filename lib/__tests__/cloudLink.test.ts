import { beforeEach, describe, expect, it } from 'vitest'
import {
  forgetCloudLink,
  forgetRemovedIds,
  linkCloud,
  pauseCloudLink,
  readCloudLink,
  readRemovedIds,
  trackRemovals,
} from '@/lib/sync/cloudLink'

const TARO = { id: 'taro', name: 'taro@example.com' }
const HANAKO = { id: 'hanako', name: 'hanako@example.com' }
const items = (...ids: string[]) => ids.map((id) => ({ id }))
const removed = () => [...readRemovedIds()].sort()

beforeEach(() => localStorage.clear())

describe('つながり', () => {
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

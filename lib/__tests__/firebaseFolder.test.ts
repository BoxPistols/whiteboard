import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CloudError } from '@/lib/sync/cloudError'
import { createFirebaseFolder } from '@/lib/sync/firebaseFolder'
import { Device } from '@/tests/cloudDevices'
import { FakeFirestore, FirebaseFailure } from '@/tests/fakeFirestore'

const PART_LIMIT = 1024 * 1024
const SEND_LIMIT = 10 * 1024 * 1024

// 縮まない文字列
const createText = (length: number): string => {
  let text = ''
  while (text.length < length) {
    text += Buffer.from(crypto.getRandomValues(new Uint8Array(65_536))).toString('base64')
  }
  return text.slice(0, length)
}

let server: FakeFirestore
let folder: ReturnType<typeof createFirebaseFolder>

beforeEach(() => {
  server = new FakeFirestore()
  folder = createFirebaseFolder('taro', server.open)
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

describe('置く・読む', () => {
  it('縮めて置き、置いたとおりに読める', async () => {
    const text = '日本語 😀 '.repeat(1000)
    const tag = await folder.write('a.json', text)
    const item = await folder.open('a.json')
    expect(item?.tag).toBe(tag)
    expect(await item?.readText()).toBe(text)
    expect(server.sends[0].size).toBeLessThan(text.length / 10)
    expect(await folder.open('b.json')).toBeNull()
  })

  it('大きい中身は、1つの文書にも、一度に送れる量にも収まるように分ける', async () => {
    const text = createText(12_000_000)
    await folder.write('image-1.txt', text)
    expect((await (await folder.open('image-1.txt'))?.readText()) === text).toBe(true)
    expect(server.pathsIn('parts').length).toBeGreaterThan(6)
    server.sends.forEach(({ count, size }) => {
      expect(size / Math.max(1, count - 1)).toBeLessThan(PART_LIMIT)
      // 送るときは、4文字で3バイトを表す
      expect((size * 4) / 3).toBeLessThan(SEND_LIMIT)
    })
    // 途中で切れたときのための見出しは残らない
    expect(server.pathsIn('files')).toEqual(['users/taro/files/image-1.txt'])
  })

  it('書き直すか消すと、前の中身も消える', async () => {
    const first = await folder.write('a.json', '1')
    const second = await folder.write('a.json', '2', first)
    expect(server.pathsIn('parts')).toEqual([`users/taro/parts/${second}-0`])
    await folder.remove('a.json', second)
    expect(server.docs.size).toBe(0)
  })

  it('大きい中身を送る途中で切れたら、後で片付けられる名前で残る', async () => {
    server.onCommit = () => {
      throw new FirebaseFailure('unavailable')
    }
    const text = createText(9_000_000)
    await expect(folder.write('page-1.json', text)).rejects.toMatchObject({ kind: 'offline' })
    const [item, ...rest] = await folder.list()
    expect(rest).toEqual([])
    expect(item.name).toMatch(/^image-[0-9a-f-]+\.txt$/)
    server.onCommit = null
    await folder.remove(item.name, item.tag)
    expect(server.docs.size).toBe(0)
  })
})

describe('ほかの端末と重なったとき', () => {
  it('読んだときから変わっていれば、書かない・消さない', async () => {
    const first = await folder.write('board.json', '1', null)
    await expect(folder.write('board.json', 'x', null)).rejects.toMatchObject({ kind: 'changed' })
    await folder.write('board.json', '2', first)
    await expect(folder.write('board.json', 'x', first)).rejects.toMatchObject({ kind: 'changed' })
    await expect(folder.remove('board.json', first)).rejects.toMatchObject({ kind: 'changed' })
    await expect(folder.remove('none', first)).rejects.toMatchObject({ kind: 'missing' })
    expect(await (await folder.open('board.json'))?.readText()).toBe('2')
  })

  it('書けたのに返事だけが届かなくても、置いた中身を消さない', async () => {
    const first = await folder.write('board.json', '1', null)
    server.lostReplies = 1
    const second = await folder.write('board.json', '2', first)
    const item = await folder.open('board.json')
    expect(item?.tag).toBe(second)
    expect(await item?.readText()).toBe('2')
  })

  it('送る直前に、やめられる', async () => {
    const stop = () => {
      throw new CloudError('changed')
    }
    await expect(folder.write('board.json', '1', null, stop)).rejects.toMatchObject({
      kind: 'changed',
    })
    expect(server.docs.size).toBe(0)
  })

  it('開いてから読むまでに片付けられたら、足りないものとする', async () => {
    const tag = await folder.write('a.json', 'a')
    const item = await folder.open('a.json')
    await folder.remove('a.json', tag)
    await expect(item?.readText()).rejects.toMatchObject({ kind: 'missing' })
  })
})

describe('できなかったとき', () => {
  it.each([
    ['unauthenticated', 'expired'],
    ['auth/user-token-expired', 'expired'],
    ['permission-denied', 'denied'],
    ['resource-exhausted', 'full'],
    ['not-found', 'gone'],
    ['aborted', 'postponed'],
    ['unavailable', 'offline'],
    ['unknown', 'offline'],
    ['auth/network-request-failed', 'offline'],
    ['internal', 'failed'],
  ])('%s は %s', async (code, kind) => {
    server.failure = new FirebaseFailure(code)
    await expect(folder.prepare()).rejects.toMatchObject({ kind })
  })

  it('応えなければ、つながっていないものとする', async () => {
    vi.useFakeTimers()
    const waiting = createFirebaseFolder('taro', () => new Promise(() => undefined)).prepare()
    const result = expect(waiting).rejects.toMatchObject({ kind: 'offline' })
    await vi.advanceTimersByTimeAsync(30_000)
    await result
    vi.useRealTimers()
  })
})

it('2台の変更が合わさる', async () => {
  const mac = new Device(folder)
  const phone = new Device(createFirebaseFolder('taro', server.open))
  mac.write('ページ 1', 'はじめ')
  await mac.sync()
  await phone.sync()
  mac.add('企画', 'mac')
  phone.write('ページ 1', 'iPhone で直した')
  await mac.sync()
  await phone.sync()
  await mac.sync()
  expect(mac.texts).toEqual([['iPhone で直した'], ['mac']])
  expect(phone.texts).toEqual(mac.texts)
})

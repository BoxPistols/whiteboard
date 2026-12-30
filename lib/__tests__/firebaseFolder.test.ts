import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CloudError } from '@/lib/sync/cloudError'
import { CONTENT_FILE } from '@/lib/sync/contentFiles'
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

// 1つの文書にも、一度に送れる量にも収まっているか
const expectSendable = () =>
  server.sends.forEach(({ size, largest }) => {
    expect(largest).toBeLessThan(PART_LIMIT)
    // 送るときは、4文字で3バイトを表す
    expect((size * 4) / 3).toBeLessThan(SEND_LIMIT)
  })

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
    expectSendable()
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

  it('大きい中身も、一度に送れる量に分けて消す', async () => {
    const first = await folder.write('image-1.txt', createText(12_000_000))
    const second = await folder.write('image-1.txt', createText(12_000_000), first)
    expect(server.pathsIn('files')).toEqual(['users/taro/files/image-1.txt'])
    expect(server.pathsIn('parts').every((path) => path.includes(second))).toBe(true)
    await folder.remove('image-1.txt', second)
    expect(server.docs.size).toBe(0)
    expectSendable()
  })

  it('大きい中身を消す途中で切れたら、後で続きから消せる', async () => {
    const tag = await folder.write('image-1.txt', createText(12_000_000))
    let count = 0
    server.onCommit = () => {
      if ((count += 1) === 3) throw new FirebaseFailure('unavailable')
    }
    await expect(folder.remove('image-1.txt', tag)).rejects.toMatchObject({ kind: 'offline' })
    server.onCommit = null
    expect(await folder.open('image-1.txt')).toBeNull()
    const [item] = await folder.list()
    expect(item.name).toMatch(CONTENT_FILE)
    await folder.remove(item.name, item.tag)
    expect(server.docs.size).toBe(0)
  })

  it('前の中身を消せなくても、書けたことに変わりはない', async () => {
    const first = await folder.write('image-1.txt', createText(12_000_000))
    let count = 0
    server.onCommit = () => {
      if ((count += 1) === 2) throw new FirebaseFailure('unavailable')
    }
    const second = await folder.write('image-1.txt', 'a', first)
    server.onCommit = null
    const item = await folder.open('image-1.txt')
    expect(item?.tag).toBe(second)
    expect(await item?.readText()).toBe('a')
    expect(await folder.list()).toHaveLength(2)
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

  it('大きい中身を送る間に片付けられていたら、ほかの端末が置いた写真を壊さない', async () => {
    const photo = createText(9_000_000)
    const phone = createFirebaseFolder('taro', server.open)
    let isFirst = true
    const wakeLate = async () => {
      if (!isFirst) return
      isFirst = false
      const [draft] = await phone.list()
      await phone.remove(draft.name, draft.tag)
      await phone.write('image-1.txt', photo)
    }
    server.onTransaction = wakeLate
    await expect(folder.write('image-1.txt', photo)).rejects.toMatchObject({ kind: 'changed' })
    expect((await (await folder.open('image-1.txt'))?.readText()) === photo).toBe(true)
    // 片付けられた後に送った分は、後で片付けられるようにしておく
    const [spare, ...rest] = (await folder.list()).filter(({ name }) => name !== 'image-1.txt')
    expect(rest).toEqual([])
    expect(spare.name).toMatch(CONTENT_FILE)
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

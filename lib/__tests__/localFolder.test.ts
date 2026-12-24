import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createLocalFolder, openSubfolder } from '@/lib/sync/localFolder'
import type { CloudFolder } from '@/lib/sync/cloudTypes'
import { FakeDirectory } from '@/tests/fakeDirectory'

let directory: FakeDirectory
let folder: CloudFolder

const readText = async (name: string) => (await folder.open(name))?.readText()

beforeEach(() => {
  directory = FakeDirectory.create('sync')
  folder = createLocalFolder(async () => directory.handle)
})

describe('読み書き', () => {
  it('書いた内容を読める。書き換えると tag が変わる', async () => {
    const first = await folder.write('a.json', 'いち')
    expect(await readText('a.json')).toBe('いち')
    const second = await folder.write('a.json', 'に', first)
    expect(second).not.toBe(first)
    expect((await folder.open('a.json'))?.tag).toBe(second)
  })

  it('無いファイルは null。書き始めたばかりの、空のファイルも無いものとする', async () => {
    expect(await folder.open('a.json')).toBeNull()
    await directory.getFileHandle('a.json', { create: true })
    expect(await folder.open('a.json')).toBeNull()
    expect(await folder.list()).toEqual([])
  })

  it('ほかで書き換えられていたら、書かずに伝える', async () => {
    const tag = await folder.write('a.json', 'いち')
    await folder.write('a.json', 'ほか')
    await expect(folder.write('a.json', 'に', tag)).rejects.toMatchObject({ kind: 'changed' })
    await expect(folder.write('a.json', 'に', null)).rejects.toMatchObject({ kind: 'changed' })
    expect(await readText('a.json')).toBe('ほか')
  })

  it('ファイルだけを一覧にし、時刻を付ける', async () => {
    const tag = await folder.write('a.json', 'いち')
    await directory.getDirectoryHandle('sub', { create: true })
    expect(await folder.list()).toEqual([{ name: 'a.json', tag, modifiedAt: 2000 }])
  })

  it('書き換わっていないときだけ消す', async () => {
    const tag = await folder.write('a.json', 'いち')
    await expect(folder.remove('a.json', 'old')).rejects.toMatchObject({ kind: 'changed' })
    await folder.remove('a.json', tag)
    expect(await folder.open('a.json')).toBeNull()
    await expect(folder.remove('a.json', tag)).rejects.toMatchObject({ kind: 'missing' })
  })

  it('書く直前に取りやめたら、前の内容が残る', async () => {
    await folder.write('a.json', 'いち')
    const stop = () => {
      throw new Error('stop')
    }
    vi.spyOn(console, 'error').mockImplementationOnce(() => undefined)
    await expect(folder.write('a.json', 'に', undefined, stop)).rejects.toMatchObject({
      kind: 'failed',
    })
    expect(await readText('a.json')).toBe('いち')
  })
})

describe('できなかったとき', () => {
  it('許可が無ければ、許可が要ることを伝える', async () => {
    directory.access.state = 'prompt'
    await expect(folder.open('a.json')).rejects.toMatchObject({ kind: 'expired' })
    await expect(folder.list()).rejects.toMatchObject({ kind: 'expired' })
    await expect(folder.write('a.json', 'いち')).rejects.toMatchObject({ kind: 'expired' })
  })

  it('空きが足りなければ伝える', async () => {
    directory.writeErrors = ['QuotaExceededError']
    await expect(folder.write('a.json', 'いち')).rejects.toMatchObject({ kind: 'full' })
  })

  it('パソコンに中身が無いファイルは、まだ届いていないものとする', async () => {
    await folder.write('a.json', 'いち')
    directory.readError = 'NotReadableError'
    await expect(readText('a.json')).rejects.toMatchObject({ kind: 'missing' })
  })

  describe('ほかのアプリが使っている間', () => {
    beforeEach(() => {
      vi.useFakeTimers()
      return () => vi.useRealTimers()
    })

    it('少し待って書き直す', async () => {
      directory.writeErrors = ['NoModificationAllowedError', 'NoModificationAllowedError']
      const task = folder.write('a.json', 'いち')
      await vi.runAllTimersAsync()
      await task
      expect(await readText('a.json')).toBe('いち')
    })

    it('空かなければ、できなかったことを伝える', async () => {
      vi.spyOn(console, 'error').mockImplementationOnce(() => undefined)
      directory.writeErrors = Array.from({ length: 3 }, () => 'NoModificationAllowedError')
      const task = expect(folder.write('a.json', 'いち')).rejects.toMatchObject({ kind: 'failed' })
      await vi.runAllTimersAsync()
      await task
    })
  })

  it('選んだフォルダが無くなっていれば、見つからないことを伝える', async () => {
    const parent = FakeDirectory.create('gone')
    parent.getDirectoryHandle = () => Promise.reject(new DOMException('', 'NotFoundError'))
    await expect(openSubfolder(parent.handle, 'files')).rejects.toMatchObject({ kind: 'gone' })
  })
})

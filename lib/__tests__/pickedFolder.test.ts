import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  canPickFolder,
  openPickedFolder,
  pickFolder,
  requestFolderAccess,
} from '@/lib/sync/pickedFolder'
import { FakeDirectory } from '@/tests/fakeDirectory'

const saved = vi.hoisted(() => new Map<string, unknown>())
vi.mock('@/lib/storage', () => ({
  loadFolderRecords: vi.fn(async () => [...saved.values()]),
  saveFolderRecord: vi.fn(async (id: string, record: unknown) => {
    saved.set(id, record)
  }),
}))
const { loadFolderRecords, saveFolderRecord } = await import('@/lib/storage')

const picker = vi.fn<NonNullable<Window['showDirectoryPicker']>>()
const choose = (directory: FakeDirectory) => {
  picker.mockResolvedValueOnce(directory.handle)
  return pickFolder()
}
const chooseNew = async (name = 'OneDrive') => {
  const directory = FakeDirectory.create(name)
  const account = await choose(directory)
  if (!account) throw new Error('not picked')
  return { directory, account }
}

beforeEach(() => {
  vi.clearAllMocks()
  saved.clear()
  window.showDirectoryPicker = picker
  return () => delete window.showDirectoryPicker
})

it('選択画面の無いブラウザでは使えない', () => {
  expect(canPickFolder()).toBe(true)
  delete window.showDirectoryPicker
  expect(canPickFolder()).toBe(false)
})

describe('フォルダを選ぶ', () => {
  it('選んだフォルダの中に、このアプリのフォルダを作って読み書きする', async () => {
    const { directory, account } = await chooseNew()
    expect(account).toMatchObject({ place: 'folder', name: 'OneDrive' })
    const { lists, files } = openPickedFolder(account.id)
    await lists.write('a.json', '一覧')
    await files.write('b.json', '中身')
    expect(directory.textAt('The White Board/devices/a.json')).toBe('一覧')
    expect(directory.textAt('The White Board/files/b.json')).toBe('中身')
  })

  it('このアプリのフォルダそのものを選んでも、中にもう1つ作らない', async () => {
    const { directory, account } = await chooseNew('The White Board')
    await openPickedFolder(account.id).lists.write('a.json', '一覧')
    expect(directory.textAt('devices/a.json')).toBe('一覧')
  })

  it('名前を変えたこのアプリのフォルダも、中身で見分ける', async () => {
    const directory = FakeDirectory.create('ボード')
    const devices = await directory.getDirectoryHandle('devices', { create: true })
    const list = await devices.getFileHandle(`board-${crypto.randomUUID()}.json`, { create: true })
    await (await list.createWritable()).close()
    const account = await choose(directory)
    await openPickedFolder(account!.id).lists.write('a.json', '一覧')
    expect(directory.textAt('devices/a.json')).toBe('一覧')
  })

  it('同じ名前のフォルダがあるだけなら、このアプリのフォルダとは見なさない', async () => {
    const directory = FakeDirectory.create('仕事')
    await directory.getDirectoryHandle('devices', { create: true })
    await directory.getDirectoryHandle('files', { create: true })
    const account = await choose(directory)
    await openPickedFolder(account!.id).lists.write('a.json', '一覧')
    expect(directory.textAt('devices/a.json')).toBeUndefined()
    expect(directory.textAt('The White Board/devices/a.json')).toBe('一覧')
  })

  it('同じフォルダを選び直したら続きから、別のフォルダなら新しく始める', async () => {
    const { directory, account } = await chooseNew()
    expect((await choose(directory.pickAgain()))?.id).toBe(account.id)
    expect((await chooseNew()).account.id).not.toBe(account.id)
    expect((await choose(directory.pickAgain()))?.id).toBe(account.id)
  })

  it('前に選んだフォルダの中の、このアプリのフォルダを選んでも、続きから始める', async () => {
    const { directory, account } = await chooseNew()
    const inner = await directory.getDirectoryHandle('The White Board')
    expect((await choose(inner))?.id).toBe(account.id)
    await openPickedFolder(account.id).lists.write('a.json', '一覧')
    expect(directory.textAt('The White Board/devices/a.json')).toBe('一覧')
    expect((await choose(directory.pickAgain()))?.id).toBe(account.id)
  })

  it('前に選んだフォルダを読めなければ、新しいフォルダとして始めない', async () => {
    const { directory } = await chooseNew()
    vi.mocked(saveFolderRecord).mockClear()
    vi.mocked(loadFolderRecords).mockRejectedValueOnce(new Error('broken'))
    await expect(choose(directory.pickAgain())).rejects.toMatchObject({ kind: 'unsaved' })
    expect(saveFolderRecord).not.toHaveBeenCalled()
  })

  it('取りやめたら null', async () => {
    picker.mockRejectedValueOnce(new DOMException('', 'AbortError'))
    expect(await pickFolder()).toBeNull()
  })

  it('許可されなければ、使えなかったことを伝える', async () => {
    const directory = FakeDirectory.create('OneDrive', { state: 'prompt', answer: 'denied' })
    await expect(choose(directory)).rejects.toMatchObject({ kind: 'denied' })
    picker.mockRejectedValueOnce(new DOMException('', 'SecurityError'))
    await expect(pickFolder()).rejects.toMatchObject({ kind: 'denied' })
    expect(saveFolderRecord).not.toHaveBeenCalled()
  })

  it('覚えられなければ、つながったことにしない', async () => {
    vi.mocked(saveFolderRecord).mockRejectedValueOnce(new Error('full'))
    await expect(chooseNew()).rejects.toMatchObject({ kind: 'unsaved' })
  })
})

describe('次に開いたとき', () => {
  it('許可が要ることを伝え、許可されたら続きを読める', async () => {
    const { directory, account } = await chooseNew()
    await openPickedFolder(account.id).lists.write('a.json', '一覧')
    directory.access.state = 'prompt'
    const { lists } = openPickedFolder(account.id)
    await expect(lists.open('a.json')).rejects.toMatchObject({ kind: 'expired' })
    expect(await requestFolderAccess(account.id)).toBe(true)
    expect(await (await lists.open('a.json'))?.readText()).toBe('一覧')
  })

  it('許可されなければ false', async () => {
    const { directory, account } = await chooseNew()
    Object.assign(directory.access, { state: 'prompt', answer: 'denied' })
    expect(await requestFolderAccess(account.id)).toBe(false)
  })

  it('覚えたフォルダが無いか、別のフォルダなら、見つからないことを伝える', async () => {
    const { account } = await chooseNew()
    const { lists } = openPickedFolder('other')
    await expect(lists.list()).rejects.toMatchObject({ kind: 'gone' })
    saved.clear()
    await expect(requestFolderAccess(account.id)).rejects.toMatchObject({ kind: 'gone' })
  })
})

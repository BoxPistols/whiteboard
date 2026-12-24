import { CloudError, isCloudError, type CloudErrorKind } from './cloudError'
import type { CloudFolder, CloudItem, OpenedItem } from './cloudTypes'
import { forEachParallel } from './contentFiles'

// パソコンのフォルダを読み書きする（File System Access API）

const KINDS: Partial<Record<string, CloudErrorKind>> = {
  // まだ許可していないか、取り消された
  NotAllowedError: 'expired',
  SecurityError: 'expired',
  QuotaExceededError: 'full',
  NotFoundError: 'missing',
  // 同期アプリが置き換えている途中か、パソコンに中身を置いていないファイルを、つながらない間に読んだ
  NotReadableError: 'missing',
}
// 同期アプリやウイルス対策ソフトが使っている間は書けないため、少し待って試し直す
const BUSY_NAMES = ['NoModificationAllowedError', 'InvalidStateError']
const RETRY_DELAYS_MS = [200, 1000]

const nameOf = (error: unknown): string => (error instanceof DOMException ? error.name : '')

const toCloudError = (error: unknown): CloudError => {
  if (error instanceof CloudError) return error
  const kind = KINDS[nameOf(error)] ?? 'failed'
  if (kind === 'failed') console.error('Sync folder:', error)
  return new CloudError(kind)
}

const run = async <T>(task: () => Promise<T>): Promise<T> => {
  try {
    return await task()
  } catch (error) {
    throw toCloudError(error)
  }
}

const runWhenFree = async <T>(task: () => Promise<T>, delays = RETRY_DELAYS_MS): Promise<T> => {
  try {
    return await task()
  } catch (error) {
    if (delays.length === 0 || !BUSY_NAMES.includes(nameOf(error))) throw error
    await new Promise((resolve) => setTimeout(resolve, delays[0]))
    return runWhenFree(task, delays.slice(1))
  }
}

const tagOf = ({ lastModified, size }: File): string => `${lastModified}-${size}`

// 無ければ作って開く。元のフォルダが無くなっていれば、見つからないことを伝える
export const openSubfolder = async (
  parent: FileSystemDirectoryHandle,
  name: string
): Promise<FileSystemDirectoryHandle> => {
  try {
    return await run(() => parent.getDirectoryHandle(name, { create: true }))
  } catch (error) {
    throw isCloudError(error, 'missing') ? new CloudError('gone') : error
  }
}

// openDirectory は、読み書きするフォルダを開く。途中で消されることがあるため、毎回開く
export const createLocalFolder = (
  openDirectory: () => Promise<FileSystemDirectoryHandle>
): CloudFolder => {
  const findFile = async (name: string): Promise<File | null> => {
    const directory = await openDirectory()
    try {
      const file = await run(async () => (await directory.getFileHandle(name)).getFile())
      // 書き始めたところか、途中までしか届いていない
      return file.size > 0 ? file : null
    } catch (error) {
      if (isCloudError(error, 'missing')) return null
      throw error
    }
  }

  const checkTag = async (name: string, tag: string | null) => {
    const file = await findFile(name)
    if ((file ? tagOf(file) : null) !== tag) throw new CloudError('changed')
  }

  return {
    prepare: async () => {
      await openDirectory()
    },
    open: async (name): Promise<OpenedItem | null> => {
      const file = await findFile(name)
      return file && { tag: tagOf(file), readText: () => run(() => file.text()) }
    },
    write: async (name, text, tag, beforeSend) => {
      if (tag !== undefined) await checkTag(name, tag)
      const directory = await openDirectory()
      return run(() =>
        runWhenFree(async () => {
          const handle = await directory.getFileHandle(name, { create: true })
          // 別のファイルに書いておき、閉じたときに置き換わる。途中で止まっても、前の内容は壊れない
          const writable = await handle.createWritable()
          try {
            await writable.write(text)
            beforeSend?.()
          } catch (error) {
            await writable.abort().catch(() => undefined)
            throw error
          }
          await writable.close()
          return tagOf(await handle.getFile())
        })
      )
    },
    list: async () => {
      const directory = await openDirectory()
      const names: string[] = []
      await run(async () => {
        for await (const [name, { kind }] of directory.entries()) {
          if (kind === 'file') names.push(name)
        }
      })
      const items: CloudItem[] = []
      await forEachParallel(names, async (name) => {
        const file = await findFile(name)
        if (file) items.push({ name, tag: tagOf(file), modifiedAt: file.lastModified })
      })
      return items
    },
    remove: async (name, tag) => {
      if (!(await findFile(name))) throw new CloudError('missing')
      await checkTag(name, tag)
      const directory = await openDirectory()
      await run(() => runWhenFree(() => directory.removeEntry(name)))
    },
  }
}

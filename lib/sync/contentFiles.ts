import { isCloudError } from './cloudError'
import type { CloudFile, CloudFolder } from './cloudTypes'
import { packImages, unpackImages, type PackedText } from './images'

// ページや部品の中身を、ファイルとして置く・読む

export type ContentKind = 'page' | 'component'

// このアプリが置いたファイルの名前。ほかのものは、片付けのときも触らない
export const CONTENT_FILE = /^(page|component|image)-[0-9a-f-]+\.(json|txt)$/

// 一度に受け渡すファイルの数
const PARALLEL_COUNT = 4

export const forEachParallel = async <T>(
  items: T[],
  action: (item: T) => Promise<void>
): Promise<void> => {
  const queue = [...items]
  const work = async (): Promise<void> => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) await action(item)
  }
  await Promise.all(Array.from({ length: PARALLEL_COUNT }, work))
}

// ファイルに置く形。写真は別のファイルに分ける
export const toFileContent = (content: unknown): Promise<PackedText> =>
  packImages(JSON.stringify(content))

// known は、もう置いてある写真。新しく置いた分を加える。mark は、ファイルの名前に入れる印
export const writeContent = async (
  folder: CloudFolder,
  kind: ContentKind,
  content: unknown,
  known: Set<string>,
  mark?: string
): Promise<CloudFile> => {
  const { text, images } = await toFileContent(content)
  const added = [...images].filter(([name]) => !known.has(name))
  await forEachParallel(added, async ([name, url]) => {
    await folder.write(name, url)
    known.add(name)
  })
  const file = `${[kind, mark, crypto.randomUUID()].filter(Boolean).join('-')}.json`
  await folder.write(file, text)
  return { file, images: [...images.keys()] }
}

const readText = async (folder: CloudFolder, name: string): Promise<string | null> => {
  try {
    return (await (await folder.open(name))?.readText()) ?? null
  } catch (error) {
    // 開いてから中身を受け取るまでの間に、片付けられていることがある
    if (isCloudError(error, 'missing')) return null
    throw error
  }
}

// ファイルが足りなければ null。前に置いた版（previous）が手元にあれば、同じ写真はそこから使う
export const readContent = async (
  folder: CloudFolder,
  { file, images: names }: CloudFile,
  previous?: unknown
): Promise<unknown> => {
  const text = await readText(folder, file)
  if (text === null) return null
  const images =
    names.length > 0 && previous !== undefined
      ? (await toFileContent(previous)).images
      : new Map<string, string>()
  await forEachParallel(
    names.filter((name) => !images.has(name)),
    async (name) => {
      const url = await readText(folder, name)
      if (url !== null) images.set(name, url)
    }
  )
  if (names.some((name) => !images.has(name))) return null
  try {
    return JSON.parse(unpackImages(text, images)) as unknown
  } catch {
    return null
  }
}

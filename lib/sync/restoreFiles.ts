import type { BoardContent, CloudFile, CloudFolder } from './cloudTypes'
import { toFileContent } from './contentFiles'
import { componentRev, type LocalBoard } from './mergeBoard'

// 一覧に載っているのに無くなったファイルを、手元の内容から同じ名前で置き直す。
// 利用者がフォルダの中を片付けたときや、遅れて届いた一覧が、片付けた後のファイルを指しているときのため

export const restoreFiles = async (
  folder: CloudFolder,
  names: ReadonlySet<string>,
  { pages, components }: BoardContent,
  local: LocalBoard
): Promise<void> => {
  const restore = async ({ file, images }: CloudFile, content: unknown) => {
    if (![file, ...images].some((name) => !names.has(name))) return
    const { text, images: found } = await toFileContent(content)
    for (const name of images) {
      const url = found.get(name)
      if (url !== undefined && !names.has(name)) await folder.write(name, url)
    }
    if (!names.has(file)) await folder.write(file, text)
  }
  for (const entry of pages) {
    const mine = local.pages.find(({ id, rev }) => id === entry.id && rev === entry.rev)
    if (mine) await restore(entry, { canvasData: mine.canvasData, layers: mine.layers })
  }
  for (const entry of components) {
    const mine = local.components.find(({ id }) => id === entry.id)
    if (mine && componentRev(mine) === entry.rev) await restore(entry, mine)
  }
}

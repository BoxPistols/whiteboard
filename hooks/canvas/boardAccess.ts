import type { fabric } from 'fabric'
import { hasSameContent } from '@/lib/editor/pageList'
import { savePagesToDB, saveLibraryRecord } from '@/lib/storage'
import { COMPONENTS_STORAGE_KEY } from '@/lib/components/componentConstants'
import { getSaveError } from '@/lib/slices/pagesSlice'
import { useCanvasStore } from '@/lib/store'
import type { Page } from '@/lib/storeHelpers'
import { CloudError } from '@/lib/sync/cloudError'
import type { LocalBoard } from '@/lib/sync/mergeBoard'
import type { BoardAccess } from '@/lib/sync/syncTypes'
import { resumeWriting, readWritingPlace } from '@/lib/text/resumeWriting'

interface BoardSession {
  canvas: fabric.Canvas
  // 操作や保存、ほかのタブの内容の取り込みが終わっていて、開いているページを入れ替えられるか
  isSettled: () => boolean
  // 読み込みの途中の内容を、保存や記録をしないまま行う（usePageSync）
  runQuietly: (task: () => Promise<void>, resume?: () => void) => Promise<void>
  reopenPage: (pages: Page[], pageId: string, options: { isCopy: boolean }) => Promise<void>
  refreshInstances: () => void
}

const { getState, setState } = useCanvasStore

const save = async ({ pages, components }: LocalBoard): Promise<void> => {
  try {
    await Promise.all([savePagesToDB(pages), saveLibraryRecord(COMPONENTS_STORAGE_KEY, components)])
  } catch {
    throw new CloudError('unsaved')
  }
  // トークンは、入れ替えたときに保存を終えている
  if (getSaveError(getState().saveErrors)) throw new CloudError('unsaved')
}

// クラウドとの同期（lib/sync）が、いまの内容を読み、合わせた内容に入れ替えるための口
export const createBoardAccess = ({
  canvas,
  isSettled,
  runQuietly,
  reopenPage,
  refreshInstances,
}: BoardSession): BoardAccess => {
  // 部品とトークンを入れ替える。前の記録にも入れないと、次の取り消しで巻き戻る
  const replaceLibrary = ({ components, tokens }: LocalBoard): boolean => {
    const { components: before, tokensData, restoreTokens, rebaseHistory } = getState()
    const isComponentsSame =
      components.length === before.length && components.every((c, i) => c === before[i])
    if (isComponentsSame && tokens === tokensData) return false
    if (tokens !== tokensData) restoreTokens(tokens)
    if (!isComponentsSame) setState({ components })
    rebaseHistory()
    return !isComponentsSame
  }

  return {
    read: () => {
      const { pages, components, tokensData, componentEdit, saveErrors } = getState()
      if (!isSettled() || componentEdit || getSaveError(saveErrors)) return null
      return { pages, components, tokens: tokensData }
    },
    replace: async (next, copies) => {
      if (!isSettled()) throw new CloudError('postponed')
      const { pages, currentPageId } = getState()
      const open = pages.find((page) => page.id === currentPageId)
      const nextId = copies.get(currentPageId) ?? currentPageId
      const target = next.pages.find((page) => page.id === nextId) ?? next.pages[0]
      const isSamePage = open?.id === target.id && hasSameContent(open, target)
      const place = isSamePage ? null : readWritingPlace(canvas)
      let isInstanceStale = false
      const showing = runQuietly(
        async () => {
          const isLibraryChanged = replaceLibrary(next)
          isInstanceStale = isSamePage && isLibraryChanged
          if (isSamePage) setState({ pages: next.pages })
          else await reopenPage(next.pages, target.id, { isCopy: nextId !== currentPageId })
        },
        () => place && resumeWriting(canvas, place)
      )
      try {
        await Promise.all([showing, save(next)])
      } finally {
        // 保存できなくても、部品はもう入れ替わっている
        if (isInstanceStale) refreshInstances()
      }
    },
  }
}

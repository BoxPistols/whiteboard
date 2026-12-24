import type { fabric } from 'fabric'
import { internalsOf } from '../canvas/internals'
import { withoutDimming } from '../canvas/renderHooks'
import { serializeCanvas, type SerializedCanvas } from '../canvas/serialize'
import { boxToScreen } from '../canvas/viewport'
import { mapContents, readDefinitions } from '../components/library'
import { downloadBlob } from '../dom/download'
import { isFrame, withFrameMembers } from '../frames/frames'
import { getSceneBox, unionBoxes, type SceneBox } from '../geometry/absolute'
import { withClosedGroups } from '../groups/groupEditing'
import { getPaintedBox } from '../label/lineLabel'
import type { PageContent } from '../slices/pagesSlice'
import { useCanvasStore } from '../store'
import { stopTextEditing } from '../text/writing'
import { replaceTokenRefs } from '../tokens/mergeTokens'
import { NOTICE_LABELS } from './labels'
import { getSelectedRoots } from './objectGraph'
import { isLayer } from './safeObject'
import { toSafeSvg } from './safeSvg'

const FILE_VERSION = '1.3.0'
// 書き出す範囲のまわりの余白。選んだ要素だけのときは、影が切れない分だけにする
const BOARD_MARGIN = 32
const SELECTION_MARGIN = 16
const IMAGE_TYPE = 'image/png'
const IMAGE_SCALE = 2
// 端末によっては、これより大きな画像を作れない
const MAX_IMAGE_SIDE = 8192
const MAX_IMAGE_PIXELS = 16_777_216

interface BoardFile extends Partial<PageContent> {
  pages?: PageContent[]
  components?: unknown
  tokens?: unknown
}

const isPageContent = (raw: unknown): raw is PageContent => {
  if (!raw || typeof raw !== 'object') return false
  const { canvas, layers } = raw as Partial<PageContent>
  const isBoard = canvas === null || Array.isArray((canvas as Partial<SerializedCanvas>)?.objects)
  return isBoard && (layers === undefined || Array.isArray(layers))
}

// 形の合わない名前・メモ・レイヤーは、画面を表示できなくするため使わない。レイヤーは要素から作り直される
const cleanPage = ({ name, notes, canvas, layers }: PageContent): PageContent => ({
  ...(typeof name === 'string' && { name }),
  ...(typeof notes === 'string' && { notes }),
  canvas,
  ...(layers && { layers: layers.filter(isLayer) }),
})

// 以前の形式は、開いていた1ページの中身だけを持つ
const readPages = (file: BoardFile): PageContent[] => {
  const pages = Array.isArray(file.pages) ? file.pages : [file]
  return pages.every(isPageContent) ? pages.map(cleanPage) : []
}

const isExported = (obj: fabric.Object): boolean => !obj.excludeFromExport && obj.visible !== false

const boxOf = (objects: fabric.Object[], margin: number): SceneBox => {
  const { left, top, width, height } = unionBoxes(objects.map(getPaintedBox))
  return {
    left: left - margin,
    top: top - margin,
    width: width + margin * 2,
    height: height + margin * 2,
  }
}

// 指定した要素だけがあるものとして処理する（編集中の薄表示や、選択の枠は含めない）
const withOnly = <T>(canvas: fabric.Canvas, objects: fabric.Object[], run: () => T): T => {
  const internals = internalsOf(canvas)
  const all = internals._objects
  internals._objects = objects
  try {
    return withoutDimming(canvas, run)
  } finally {
    internals._objects = all
  }
}

const withWholeBoard = <T>(canvas: fabric.Canvas, run: (box: SceneBox) => T): T | null => {
  stopTextEditing(canvas)
  return withClosedGroups(canvas, () => {
    const objects = canvas.getObjects().filter(isExported)
    if (objects.length === 0) return null
    return withOnly(canvas, objects, () => run(boxOf(objects, BOARD_MARGIN)))
  })
}

const draw = (canvas: fabric.Canvas, box: SceneBox): HTMLCanvasElement => {
  const scale = Math.min(
    IMAGE_SCALE,
    MAX_IMAGE_SIDE / Math.max(box.width, box.height),
    Math.sqrt(MAX_IMAGE_PIXELS / (box.width * box.height))
  )
  return canvas.toCanvasElement(scale / canvas.getZoom(), boxToScreen(canvas, box))
}

// canvas の toBlob は、ブラウザの手が空くまで数秒待たされることがあるため使わない
const toBlob = (image: HTMLCanvasElement): Blob => {
  const [, base64] = image.toDataURL(IMAGE_TYPE).split(',')
  if (!base64) throw new Error('Failed to create an image')
  return new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: IMAGE_TYPE })
}

// ボードの全体を画像にする。何も無いときは null
export const exportPng = (canvas: fabric.Canvas): Blob | null => {
  const image = withWholeBoard(canvas, (box) => draw(canvas, box))
  return image && toBlob(image)
}

// 選んだ要素だけを、背景なしの画像にする。フレームなら、中身ごと枠ちょうどで切り取る
const drawSelection = (canvas: fabric.Canvas): HTMLCanvasElement | null => {
  const roots = getSelectedRoots(canvas)
  const included = new Set(withFrameMembers(canvas, useCanvasStore.getState().layers, roots))
  const objects = canvas.getObjects().filter((o) => included.has(o) && isExported(o))
  if (objects.length === 0) return null
  const isWholeFrame = roots.length === 1 && isFrame(roots[0])
  const box = isWholeFrame ? getSceneBox(roots[0]) : boxOf(objects, SELECTION_MARGIN)
  const { backgroundColor } = canvas
  canvas.backgroundColor = ''
  try {
    return withOnly(canvas, objects, () => draw(canvas, box))
  } finally {
    canvas.backgroundColor = backgroundColor
  }
}

// 1つだけ選んでいればそのレイヤーの、まとめて選んでいればページの名前にする
const nameOfSelection = (canvas: fabric.Canvas): string | undefined => {
  const { layers, pages, currentPageId } = useCanvasStore.getState()
  const roots = getSelectedRoots(canvas)
  const layer = layers.find((l) => l.objectId === roots[0]?.data?.id)
  if (roots.length === 1 && layer) return layer.name
  return pages.find((p) => p.id === currentPageId)?.name
}

export const saveSelectionAsImage = (canvas: fabric.Canvas): void => {
  const drawn = drawSelection(canvas)
  if (drawn) downloadBlob(toBlob(drawn), 'png', nameOfSelection(canvas))
}

// 選んだ要素を画像としてコピーする。コピーを許可しないブラウザでは、ファイルとして保存する
export const copySelectionAsImage = async (canvas: fabric.Canvas): Promise<void> => {
  const drawn = drawSelection(canvas)
  if (!drawn) return
  const { showNotice } = useCanvasStore.getState()
  const image = toBlob(drawn)
  try {
    await navigator.clipboard.write([new ClipboardItem({ [IMAGE_TYPE]: image })])
    showNotice(NOTICE_LABELS.imageCopied)
  } catch {
    downloadBlob(image, 'png', nameOfSelection(canvas))
    showNotice(NOTICE_LABELS.imageSaved)
  }
}

export const exportSvg = (canvas: fabric.Canvas): Blob | null => {
  const svg = withWholeBoard(canvas, ({ left: x, top: y, width, height }) =>
    canvas
      .toSVG({ width, height, viewBox: { x, y, width, height } })
      // fabric は背景を原点から塗るため、書き出す範囲の位置に合わせる
      .replace('<rect x="0" y="0" width="100%"', `<rect x="${x}" y="${y}" width="100%"`)
  )
  return svg ? new Blob([toSafeSvg(svg)], { type: 'image/svg+xml' }) : null
}

// 開けないページがあっても、ほかのページは書き出せるようにする
const parseCanvas = (canvasData: string | null): object | null => {
  try {
    return canvasData ? JSON.parse(canvasData) : null
  } catch {
    return null
  }
}

// すべてのページと、部品・トークンを1つのファイルにする
export const exportJson = (canvas: fabric.Canvas): Blob => {
  stopTextEditing(canvas)
  const { pages, currentPageId, layers, components, tokensData } = useCanvasStore.getState()
  const data = {
    pages: pages.map((page) => {
      const { name, notes, canvasData } = page
      // 開いているページは、まだ保存していない変更も含める
      if (page.id === currentPageId) return { name, notes, canvas: serializeCanvas(canvas), layers }
      return { name, notes, canvas: parseCanvas(canvasData), layers: page.layers }
    }),
    components,
    tokens: tokensData,
    version: FILE_VERSION,
    exportedAt: new Date().toISOString(),
  }
  return new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
}

// 書き出した JSON を、新しいページとして読み込む。形式が違うときは例外を投げる
export const importBoardFile = async (file: File): Promise<void> => {
  const data = ((JSON.parse(await file.text()) as unknown) ?? {}) as BoardFile
  const pages = readPages(data)
  if (pages.length === 0) throw new Error('Unsupported file')
  const { componentEdit, mergeComponents, mergeTokens, importPages, showNotice } =
    useCanvasStore.getState()
  // 部品の編集中はページを替えられない。部品とトークンだけが入ることも無いようにする
  if (componentEdit) {
    showNotice(NOTICE_LABELS.importWhileEditing)
    return
  }
  // 配置済みの部品とトークンの参照が解決できるよう、トークンと部品を先に取り込む
  const { aliases, hasKeptValues } = mergeTokens(data.tokens)
  const readRefs = <T>(node: T): T => replaceTokenRefs(node, aliases)
  await mergeComponents(readDefinitions(data.components).map((c) => mapContents(c, readRefs)))
  importPages(pages.map((page) => ({ ...page, canvas: readRefs(page.canvas) })))
  if (hasKeptValues) showNotice(NOTICE_LABELS.tokensKept)
}

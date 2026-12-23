import type { fabric } from 'fabric'
import type { Layer } from '@/types'
import { internalsOf } from '../canvas/internals'
import { withoutDimming } from '../canvas/renderHooks'
import { serializeCanvas } from '../canvas/serialize'
import { boxToScreen } from '../canvas/viewport'
import { getSceneBox, unionBoxes, type SceneBox } from '../geometry/absolute'
import { withClosedGroups } from '../groups/groupEditing'
import { useCanvasStore } from '../store'
import { stopTextEditing } from '../text/inlineEditor'

const FILE_VERSION = '1.2.0'
const MARGIN = 32
const IMAGE_SCALE = 2
// 端末によっては、これより大きな画像を作れない
const MAX_IMAGE_SIDE = 8192
const MAX_IMAGE_PIXELS = 16_777_216

interface BoardFile {
  canvas: object
  layers?: Layer[]
  components?: unknown
  tokens?: unknown
}

const isBoardFile = (raw: unknown): raw is BoardFile => {
  if (!raw || typeof raw !== 'object') return false
  const { canvas, layers } = raw as Partial<BoardFile>
  return !!canvas && typeof canvas === 'object' && (layers === undefined || Array.isArray(layers))
}

const isExported = (obj: fabric.Object): boolean => !obj.excludeFromExport && obj.visible !== false

const withMargin = ({ left, top, width, height }: SceneBox): SceneBox => ({
  left: left - MARGIN,
  top: top - MARGIN,
  width: width + MARGIN * 2,
  height: height + MARGIN * 2,
})

// 指定した要素だけがあるものとして処理する（編集中の薄表示や、選択の枠は含めない）
const withOnly = <T>(
  canvas: fabric.Canvas,
  objects: fabric.Object[],
  run: (box: SceneBox) => T
): T | null => {
  if (objects.length === 0) return null
  const internals = internalsOf(canvas)
  const all = internals._objects
  const box = withMargin(unionBoxes(objects.map(getSceneBox)))
  internals._objects = objects
  try {
    return withoutDimming(canvas, () => run(box))
  } finally {
    internals._objects = all
  }
}

const withWholeBoard = <T>(canvas: fabric.Canvas, run: (box: SceneBox) => T): T | null => {
  stopTextEditing(canvas)
  return withClosedGroups(canvas, () =>
    withOnly(canvas, canvas.getObjects().filter(isExported), run)
  )
}

const draw = (canvas: fabric.Canvas, box: SceneBox): HTMLCanvasElement => {
  const scale = Math.min(
    IMAGE_SCALE,
    MAX_IMAGE_SIDE / Math.max(box.width, box.height),
    Math.sqrt(MAX_IMAGE_PIXELS / (box.width * box.height))
  )
  return canvas.toCanvasElement(scale / canvas.getZoom(), boxToScreen(canvas, box))
}

const toBlob = (image: HTMLCanvasElement | null): Promise<Blob | null> =>
  new Promise((resolve) => (image ? image.toBlob(resolve) : resolve(null)))

// ボードの全体を画像にする。何も無いときは null
export const exportPng = (canvas: fabric.Canvas): Promise<Blob | null> =>
  toBlob(withWholeBoard(canvas, (box) => draw(canvas, box)))

// 選んだ要素だけを画像にする
export const exportObjectsAsPng = (
  canvas: fabric.Canvas,
  objects: fabric.Object[]
): Promise<Blob | null> =>
  toBlob(withOnly(canvas, objects.filter(isExported), (box) => draw(canvas, box)))

export const exportSvg = (canvas: fabric.Canvas): Blob | null => {
  const svg = withWholeBoard(canvas, ({ left: x, top: y, width, height }) =>
    canvas
      .toSVG({ width, height, viewBox: { x, y, width, height } })
      // fabric は背景を原点から塗るため、書き出す範囲の位置に合わせる
      .replace('<rect x="0" y="0" width="100%"', `<rect x="${x}" y="${y}" width="100%"`)
  )
  return svg ? new Blob([svg], { type: 'image/svg+xml' }) : null
}

export const exportJson = (canvas: fabric.Canvas): Blob => {
  stopTextEditing(canvas)
  const { layers, components, tokensData } = useCanvasStore.getState()
  const data = {
    canvas: serializeCanvas(canvas),
    layers,
    components,
    tokens: tokensData,
    version: FILE_VERSION,
    exportedAt: new Date().toISOString(),
  }
  return new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
}

// 書き出した JSON を読み込む。形式が違うときは例外を投げる
export const importBoardFile = async (file: File): Promise<void> => {
  const data: unknown = JSON.parse(await file.text())
  if (!isBoardFile(data)) throw new Error('Unsupported file')
  const { mergeComponents, mergeTokens, importCanvas } = useCanvasStore.getState()
  // 配置済みの部品とトークンの参照が解決できるよう、部品とトークンを先に取り込む
  await mergeComponents(data.components)
  mergeTokens(data.tokens)
  await importCanvas(data.canvas, data.layers ?? [])
}

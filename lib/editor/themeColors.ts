import type { fabric } from 'fabric'
import { formatRgba, mixOver, readRgba, type Rgba } from '../colorUtils'
import { boxContainsBox } from '../geometry/absolute'
import { isLinearObject } from '../geometry/linear'
import { isFrameShape, isSticky, markDirty, pickReadableTextColor } from '../label/shapeLabel'
import { getDefaultBackground } from '../slices/themeSlice'
import { isTextObject } from '../text/textTypes'
import { hasAutoColor } from './autoTextColor'
import { isPhoto, readScene, type Scene } from './backdrop'
import { toneOf } from './boardTone'
import { readChosenColor, type ChosenColor, type ColorKey } from './chosenColor'
import { adoptLegacyColors } from './legacyThemeColors'
import { FRAME_COLOR_PAIRS, SHAPE_COLOR_PAIRS, type Theme } from './palette'
import { adaptFill, adaptInk } from './toneColors'

const WHITE: Rgba = { r: 255, g: 255, b: 255, a: 1 }

interface Board {
  tone: Theme
  // 明るさごとの、ボードの色。いまと違う明るさのときの色は残っていないため、初期色とみなす
  colors: Record<Theme, Rgba>
  // いまの画面ではなく、もう片方の明るさにしたときの見え方を求めているか
  isPreview?: boolean
}

const readBoardColors = (background: string): Board => {
  const tone = toneOf(background)
  const colorOf = (theme: Theme) =>
    readRgba(theme === tone ? background : getDefaultBackground(theme)) ?? WHITE
  return { tone, colors: { light: colorOf('light'), dark: colorOf('dark') } }
}

// はじめの色のままの塗りと線は、明るさごとに決めた対の色に替える
const findPair = (isFrame: boolean, key: ColorKey, color: string, from: Theme) => {
  const pairs = (isFrame ? FRAME_COLOR_PAIRS : SHAPE_COLOR_PAIRS)[key]
  return pairs.find((pair) => pair[from] === color.toUpperCase())
}

const fillIn = (obj: fabric.Object, tone: Theme, { colors }: Board): string | null => {
  const chosen = readChosenColor(obj, 'fill')
  if (!chosen) return null
  const { color, tone: from } = chosen
  if (from === tone) return color
  return (
    findPair(isFrameShape(obj), 'fill', color, from)?.[tone] ??
    adaptFill(color, colors[from], colors[tone])
  )
}

// いま見せる色。変えなくてよいものは undefined
interface ShownColors {
  fill?: string
  stroke?: string
  label?: string
}

const paint = (obj: fabric.Object, colors: Omit<ShownColors, 'label'>): boolean => {
  const isChanged = (['fill', 'stroke'] as const).some(
    (key) => colors[key] !== undefined && colors[key] !== obj[key]
  )
  if (!isChanged) return false
  obj.set(colors)
  markDirty(obj)
  return true
}

const hasColor = (color: unknown): boolean =>
  typeof color === 'string' && color !== '' && color !== 'transparent'

// ボードの明るさに合わせて、選んだ色から、見せる色を決める
const decideColors = (
  scene: Scene,
  index: number,
  board: Board,
  isAutoText: boolean
): ShownColors => {
  const next: ShownColors = {}
  const obj = scene.objects[index]
  // 付箋の色は、どちらの明るさでも同じ
  const isPaper = isSticky(obj)
  const isText = isTextObject(obj)
  const isLine = isLinearObject(obj)
  const fillChoice = isPaper || isLine || !hasColor(obj.fill) ? null : readChosenColor(obj, 'fill')
  const strokeChoice = isPaper || !hasColor(obj.stroke) ? null : readChosenColor(obj, 'stroke')
  const { label } = obj.data ?? {}
  const labelTone = label?.fill ? label.baseTheme : undefined
  const isAuto = isAutoText && hasAutoColor(obj)

  // 選んだときと同じ明るさのボードでは、選んだ色のまま
  const isSwitched = [!isAuto && fillChoice?.tone, strokeChoice?.tone, labelTone].some(
    (tone) => !!tone && tone !== board.tone
  )
  const behind = isSwitched
    ? scene.findBehind(index, (box) => boxContainsBox(box, scene.boxOf(obj)))
    : undefined
  // 写真への書き込みは、写真が変わらないため、色も変えない
  const isOnPhoto = !!behind && isPhoto(behind)
  const backing = (surface: fabric.Object | undefined, tone: Theme, below: Rgba): Rgba => {
    if (!surface) return below
    // 後ろにあるものは、先に決めて塗ってある。自分の塗りは、まだ塗っていない
    const isPainted = tone === board.tone && surface !== obj && !board.isPreview
    const decided = tone === board.tone && surface === obj ? next.fill : undefined
    const color = isPainted ? undefined : (decided ?? fillIn(surface, tone, board))
    const rgba = readRgba(color ?? surface.fill)
    return mixOver(rgba && { ...rgba, a: rgba.a * (surface.opacity ?? 1) }, below)
  }
  const inkIn = (color: string, from: Theme, surface: fabric.Object | undefined): string => {
    if (from === board.tone || isOnPhoto) return color
    const [before, after] = [from, board.tone].map((tone) =>
      backing(
        surface,
        tone,
        backing(surface === obj ? behind : undefined, tone, board.colors[tone])
      )
    )
    return adaptInk(color, before, after)
  }

  if (fillChoice && !isAuto) {
    if (isText) next.fill = inkIn(fillChoice.color, fillChoice.tone, behind)
    else next.fill = isOnPhoto ? fillChoice.color : (fillIn(obj, board.tone, board) ?? undefined)
  }
  if (strokeChoice) {
    const { color, tone } = strokeChoice
    const pair =
      tone === board.tone || isOnPhoto
        ? undefined
        : findPair(isFrameShape(obj), 'stroke', color, tone)
    // 図形の枠は、ボードの上に見えるかどうかで決める。線とペンは、載っている図形の上で見えるようにする
    const isInk = isLine || obj.type === 'path'
    next.stroke = pair?.[board.tone] ?? inkIn(color, tone, isInk ? behind : undefined)
    // 矢印は、軸と矢じりを同じ色に保つ
    if (isLine) next.fill = next.stroke
  }
  if (label?.fill && labelTone) {
    next.label = inkIn(label.baseFill ?? label.fill, labelTone, isLine ? behind : obj)
  }
  return next
}

const paintObject = (scene: Scene, index: number, board: Board, isAutoText: boolean): boolean => {
  const obj = scene.objects[index]
  const { label: labelFill, ...colors } = decideColors(scene, index, board, isAutoText)
  const isPainted = paint(obj, colors)
  const label = obj.data?.label
  if (!label || !labelFill || labelFill === label.fill) return isPainted
  obj.data = { ...obj.data, label: { ...label, fill: labelFill } }
  markDirty(obj)
  return true
}

// 要素の色が、もう片方の明るさのボードではどう見えるか。色を持たなければ undefined
export const readOtherToneColor = (
  canvas: fabric.StaticCanvas,
  obj: fabric.Object,
  key: ColorKey | 'textFill',
  background: string
): string | undefined => {
  const { tone, colors } = readBoardColors(background)
  const board: Board = { tone: tone === 'dark' ? 'light' : 'dark', colors, isPreview: true }
  const scene = readScene(canvas.getObjects())
  const index = scene.objects.indexOf(obj)
  if (index < 0) return undefined
  const { fill, stroke, label } = decideColors(scene, index, board, false)
  if (key !== 'textFill') return key === 'fill' ? fill : stroke
  if (isTextObject(obj) || label) return label ?? fill
  // 色を選んでいない図形の中の文字は、塗りに合わせて白か黒になる
  const surface = isLinearObject(obj) ? null : (fill ?? obj.fill)
  return pickReadableTextColor(surface, formatRgba(colors[board.tone]))
}

// ペンで描いている間の線の色。描き終えるまでは要素が無いため、色だけを合わせる
export const inkOnBoard = ({ color, tone }: ChosenColor, background: string): string => {
  const board = readBoardColors(background)
  if (tone === board.tone) return color
  const pair = findPair(false, 'stroke', color, tone)
  return pair?.[board.tone] ?? adaptInk(color, board.colors[tone], board.colors[board.tone])
}

// 作ったばかりの要素の色を、いまのボードの明るさに合わせる。前に選んだ色を引き継いで描くときに使う
export const fitToBoard = (obj: fabric.Object, background: string): void => {
  paintObject(readScene([obj]), 0, readBoardColors(background), false)
}

// すべての要素の色を、後ろにあるものから順に、グループや部品の中身まで含めて、いまのボードの明るさに合わせる。
// 変わったものがあれば true。isAutoText なら、白・黒の文字は adjustDefaultTextColors に任せる
export const applyThemeColors = (
  canvas: fabric.StaticCanvas,
  background: string,
  isAutoText: boolean
): boolean => {
  const board = readBoardColors(background)
  const scene = readScene(canvas.getObjects())
  scene.objects.forEach((obj) => adoptLegacyColors(obj, board.tone))
  return scene.objects
    .map((_, index) => paintObject(scene, index, board, isAutoText))
    .some((isChanged) => isChanged)
}

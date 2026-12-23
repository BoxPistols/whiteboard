import type { fabric } from 'fabric'
import type { Layer } from '@/types'
import { moveInScene } from '../geometry/absolute'
import { readContents } from './boardLayout'
import { getFrameMembers, isFrame, withFrameMembers } from './frames'

// roots のどれかに載っている書き込み（自動で並べるフレームの中だけ）
const getMarksOn = (
  canvas: fabric.StaticCanvas,
  layers: Layer[],
  roots: ReadonlySet<fabric.Object>
): fabric.Object[] => {
  const objects = canvas.getObjects()
  if (!objects.some((o) => o.data?.markOf)) return []
  return objects
    .filter((o) => isFrame(o) && !!o.data?.layout)
    .flatMap((frame) => readContents(canvas, getFrameMembers(canvas, layers, frame)).marks)
    .filter(({ item }) => item.objects.some((o) => roots.has(o)) && item.objects.length === 1)
    .map(({ mark }) => mark)
}

// 選択と一緒に動かす要素。選択中のフレームの中身と、並べた要素に載っている書き込みのうち、
// それ自体は選ばれていないもの
export const getFollowers = (
  canvas: fabric.StaticCanvas,
  layers: Layer[],
  roots: fabric.Object[]
): fabric.Object[] => {
  const selected = new Set(roots)
  const members = roots.some(isFrame) ? withFrameMembers(canvas, layers, roots) : []
  const followers = new Set([...members, ...getMarksOn(canvas, layers, selected)])
  return [...followers].filter((o) => !selected.has(o))
}

// 要素を動かす。フレームなら中身も一緒に動かす（別に動かす要素は skip で除く）
export const moveWithFollowers = (
  canvas: fabric.StaticCanvas,
  layers: Layer[],
  obj: fabric.Object,
  dx: number,
  dy: number,
  skip: Set<fabric.Object> = new Set()
): void =>
  [obj, ...getFollowers(canvas, layers, [obj]).filter((o) => !skip.has(o))].forEach((o) =>
    moveInScene(o, dx, dy)
  )

import type { fabric } from 'fabric'
import type { Layer } from '@/types'
import { getFrameMembers, isFrame, withFrameMembers } from '../frames/frames'

export type StackMode = 'front' | 'back' | 'forward' | 'backward'

// 選んだものの重なり順を変えた後の、all の並び（背面から順）。
// フレームは中身ごと動き、ほかのフレームは中身ごと越える。
// フレームの中の要素は、隠れて見えなくならないよう、そのフレームより奥へは送らない
export const restack = (
  canvas: fabric.StaticCanvas,
  layers: Layer[],
  roots: fabric.Object[],
  mode: StackMode,
  all: fabric.Object[] = canvas.getObjects()
): fabric.Object[] => {
  const moving = withFrameMembers(canvas, layers, roots)
  const rest = all.filter((o) => !moving.includes(o))
  const frameOf = new Map<fabric.Object, fabric.Object>()
  rest.filter(isFrame).forEach((frame) => {
    getFrameMembers(canvas, layers, frame).forEach((o) => frameOf.set(o, frame))
  })
  if (mode === 'front') return [...rest, ...moving]
  if (mode === 'back') {
    const sentTo = (frame?: fabric.Object) => moving.filter((o) => frameOf.get(o) === frame)
    return [...sentTo(), ...rest.flatMap((o) => (isFrame(o) ? [o, ...sentTo(o)] : [o]))]
  }

  const own = new Set(moving.map((o) => frameOf.get(o)))
  // 1回で越えるかたまり。ほかのフレームとその中身は、続いている間を1つとみなす
  const blockOf = (obj: fabric.Object): fabric.Object => {
    const frame = isFrame(obj) ? obj : frameOf.get(obj)
    return frame && !own.has(frame) ? frame : obj
  }
  const countNearest = (neighbors: fabric.Object[]): number => {
    const end = neighbors.findIndex((o) => blockOf(o) !== blockOf(neighbors[0]))
    return end < 0 ? neighbors.length : end
  }
  const lowest = all.indexOf(moving[0])
  const below = rest.filter((o) => all.indexOf(o) < lowest)
  const floor = rest.findLastIndex((o) => own.has(o)) + 1
  const at =
    mode === 'forward'
      ? below.length + countNearest(rest.slice(below.length))
      : Math.max(floor, below.length - countNearest([...below].reverse()))
  return [...rest.slice(0, at), ...moving, ...rest.slice(at)]
}

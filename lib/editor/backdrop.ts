import type { fabric } from 'fabric'
import { getSceneBox, type SceneBox } from '../geometry/absolute'

const SURFACE_TYPES = new Set(['rect', 'ellipse', 'circle', 'polygon'])

// 描く順に並べた要素。グループや部品は、中身に開く。描きかけの図形や入力欄など、保存されないものは除く
const flatten = (objects: fabric.Object[]): fabric.Object[] =>
  objects.flatMap((obj) => {
    if (obj.excludeFromExport) return []
    return obj.type === 'group' ? flatten((obj as fabric.Group).getObjects()) : [obj]
  })

const isShown = (obj: fabric.Object | undefined): boolean =>
  !obj || (obj.visible !== false && isShown(obj.group))

const isPainted = (obj: fabric.Object): boolean =>
  typeof obj.fill === 'string' && obj.fill !== '' && obj.fill !== 'transparent'

export const isPhoto = (obj: fabric.Object): boolean => obj.type === 'image'

// 後ろにあると、手前の文字や線の見え方が変わるもの
const isBacking = (obj: fabric.Object): boolean =>
  (isPhoto(obj) || (SURFACE_TYPES.has(obj.type ?? '') && isPainted(obj))) && isShown(obj)

export interface Scene {
  objects: fabric.Object[]
  boxOf: (obj: fabric.Object) => SceneBox
  // 条件に合うもののうち、すぐ後ろにあるもの
  findBehind: (index: number, covers: (box: SceneBox) => boolean) => fabric.Object | undefined
}

// ボードにあるものの重なり。要素が多くても重くならないよう、枠は要る分だけ、1回ずつ計算する
export const readScene = (roots: fabric.Object[]): Scene => {
  const objects = flatten(roots)
  const boxes = new Map<fabric.Object, SceneBox>()
  const boxOf = (obj: fabric.Object): SceneBox => {
    const known = boxes.get(obj)
    if (known) return known
    const box = getSceneBox(obj)
    boxes.set(obj, box)
    return box
  }
  return {
    objects,
    boxOf,
    findBehind: (index, covers) => {
      for (let i = index - 1; i >= 0; i -= 1) {
        if (isBacking(objects[i]) && covers(boxOf(objects[i]))) return objects[i]
      }
      return undefined
    },
  }
}
